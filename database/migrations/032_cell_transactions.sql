BEGIN;

LOCK TABLE users IN SHARE ROW EXCLUSIVE MODE;

CREATE TABLE cell_transactions (
    transaction_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id bigint NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    delta integer NOT NULL,
    transaction_type text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    CHECK (CASE transaction_type
        WHEN 'opening_balance' THEN delta >= 0
        WHEN 'adjustment' THEN delta <> 0
        WHEN 'brush_purchase' THEN delta <= 0
        WHEN 'ai_debit' THEN delta <= 0
        WHEN 'ai_refund' THEN delta >= 0
        ELSE false END)
);
CREATE UNIQUE INDEX uq_cell_opening_balance ON cell_transactions(user_id) WHERE transaction_type = 'opening_balance';
CREATE INDEX idx_cell_transactions_user ON cell_transactions(user_id, transaction_id);

-- There is no reliable historical event stream. Take the exact existing balance forward.
INSERT INTO cell_transactions(user_id, delta, transaction_type)
SELECT user_id, cells, 'opening_balance' FROM users;

ALTER TABLE user_brushes ADD COLUMN purchased_price integer CHECK (purchased_price >= 0);

CREATE TABLE ai_cell_jobs (
    request_key uuid PRIMARY KEY,
    job_type text NOT NULL CHECK (job_type IN ('sketch', 'image', 'advice')),
    status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'succeeded', 'refunded')),
    debit_transaction_id bigint NOT NULL UNIQUE REFERENCES cell_transactions(transaction_id) ON DELETE CASCADE,
    refund_transaction_id bigint UNIQUE REFERENCES cell_transactions(transaction_id) DEFERRABLE INITIALLY DEFERRED,
    created_at timestamptz NOT NULL DEFAULT now(),
    finished_at timestamptz,
    CHECK ((status = 'pending') = (finished_at IS NULL)),
    CHECK ((status = 'refunded') = (refund_transaction_id IS NOT NULL))
);
CREATE INDEX idx_ai_cell_pending ON ai_cell_jobs(created_at) WHERE status = 'pending';

CREATE FUNCTION verify_ai_cell_job_events() RETURNS trigger LANGUAGE plpgsql AS $trigger$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM cell_transactions debit
        WHERE debit.transaction_id = NEW.debit_transaction_id AND debit.transaction_type = 'ai_debit'
          AND (NEW.refund_transaction_id IS NULL OR EXISTS (
              SELECT 1 FROM cell_transactions refund
              WHERE refund.transaction_id = NEW.refund_transaction_id AND refund.transaction_type = 'ai_refund'
                AND refund.user_id = debit.user_id AND refund.delta = -debit.delta
          ))
    ) THEN
        RAISE check_violation USING MESSAGE = 'AI job payment events do not match';
    END IF;
    RETURN NEW;
END
$trigger$;
CREATE TRIGGER ai_cell_jobs_verify_events
BEFORE INSERT OR UPDATE ON ai_cell_jobs
FOR EACH ROW EXECUTE FUNCTION verify_ai_cell_job_events();

-- One statement changes the cached balance and its journal, including explicit administrative adjustments.
CREATE FUNCTION journal_cell_balance() RETURNS trigger LANGUAGE plpgsql AS $trigger$
DECLARE
    event_type text;
BEGIN
    IF TG_OP = 'INSERT' THEN
        INSERT INTO cell_transactions(user_id, delta, transaction_type)
        VALUES (NEW.user_id, NEW.cells, 'opening_balance');
    ELSE
        event_type := coalesce(nullif(current_setting('doroland.cell_transaction_type', true), ''), 'adjustment');
        IF NEW.cells <> OLD.cells OR event_type <> 'adjustment' THEN
            INSERT INTO cell_transactions(user_id, delta, transaction_type)
            VALUES (NEW.user_id, NEW.cells - OLD.cells, event_type);
        END IF;
    END IF;
    RETURN NEW;
END
$trigger$;
CREATE TRIGGER users_journal_cell_balance
AFTER INSERT OR UPDATE OF cells ON users
FOR EACH ROW EXECUTE FUNCTION journal_cell_balance();

CREATE FUNCTION apply_cell_delta(owner_id bigint, amount integer, event_type text)
RETURNS TABLE (balance integer, event_id bigint) LANGUAGE plpgsql AS $function$
DECLARE
    previous_type text := coalesce(current_setting('doroland.cell_transaction_type', true), '');
BEGIN
    IF event_type IS NULL OR event_type NOT IN ('brush_purchase', 'ai_debit', 'ai_refund') THEN
        RAISE invalid_parameter_value USING MESSAGE = 'Unsupported cell transaction type';
    END IF;
    PERFORM set_config('doroland.cell_transaction_type', event_type, true);
    UPDATE users SET cells = cells + amount
    WHERE user_id = owner_id AND cells::bigint + amount >= 0
    RETURNING cells INTO balance;
    IF FOUND THEN
        event_id := currval(pg_get_serial_sequence('cell_transactions', 'transaction_id'));
        RETURN NEXT;
    END IF;
    PERFORM set_config('doroland.cell_transaction_type', previous_type, true);
END
$function$;

CREATE FUNCTION begin_ai_cell_job(job_key uuid, owner_id bigint, operation text, cost integer)
RETURNS TABLE (balance integer) LANGUAGE plpgsql AS $function$
DECLARE
    charge record;
BEGIN
    SELECT * INTO charge FROM apply_cell_delta(owner_id, -cost, 'ai_debit');
    IF NOT FOUND THEN RETURN; END IF;
    INSERT INTO ai_cell_jobs(request_key, job_type, debit_transaction_id)
    VALUES (job_key, operation, charge.event_id);
    RETURN QUERY SELECT charge.balance;
END
$function$;

-- Retrying the same outcome returns the balance without inserting another refund.
CREATE FUNCTION finish_ai_cell_job(job_key uuid, succeeded boolean)
RETURNS integer LANGUAGE plpgsql AS $function$
DECLARE
    job record;
    refund record;
    requested_status text := CASE WHEN succeeded THEN 'succeeded' ELSE 'refunded' END;
BEGIN
    IF succeeded IS NULL THEN RAISE invalid_parameter_value USING MESSAGE = 'An AI job outcome is required'; END IF;
    SELECT j.status, debit.user_id, debit.delta INTO STRICT job
    FROM ai_cell_jobs j JOIN cell_transactions debit ON debit.transaction_id = j.debit_transaction_id
    WHERE j.request_key = job_key FOR UPDATE OF j;
    IF job.status = requested_status THEN
        RETURN (SELECT cells FROM users WHERE user_id = job.user_id);
    END IF;
    IF job.status <> 'pending' THEN
        RAISE invalid_parameter_value USING MESSAGE = 'AI cell job already settled with a different outcome';
    END IF;
    IF succeeded THEN
        UPDATE ai_cell_jobs SET status = requested_status, finished_at = now() WHERE request_key = job_key;
        RETURN (SELECT cells FROM users WHERE user_id = job.user_id);
    END IF;
    SELECT * INTO STRICT refund FROM apply_cell_delta(job.user_id, -job.delta, 'ai_refund');
    UPDATE ai_cell_jobs SET status = requested_status, finished_at = now(), refund_transaction_id = refund.event_id
    WHERE request_key = job_key;
    RETURN refund.balance;
END
$function$;

COMMIT;
