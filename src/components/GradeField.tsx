const grades = [1, 2, 3, 4, 5, 6, 7, 8, 9];

export default function GradeField({
  value,
  onChange,
  disabled,
}: {
  value: number | null;
  onChange: (grade: number | null) => void;
  disabled?: boolean;
}) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-sm font-extrabold">학년 (선택)</span>
      <select
        value={value ?? ""}
        onChange={(e) => onChange(e.target.value === "" ? null : Number(e.target.value))}
        disabled={disabled}
        className="w-full rounded-2xl border border-sky-haze bg-white px-4 py-3 text-base font-semibold outline-none transition focus:border-sky-deep focus:ring-3 focus:ring-sky-deep/20"
      >
        <option value="">미설정</option>
        {grades.map((grade) => (
          <option key={grade} value={grade}>
            {grade <= 6 ? `초등학교 ${grade}학년` : `중학교 ${grade - 6}학년`}
          </option>
        ))}
      </select>
    </label>
  );
}
