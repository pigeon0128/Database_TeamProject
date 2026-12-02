// This preload runs only inside the HTTP test server. No provider requests leave the process.
globalThis.fetch = async (url, init) => {
  const endpoint = new URL(url);
  if (endpoint.origin === "https://api.openai.com" && endpoint.pathname === "/v1/moderations") {
    return Response.json({ results: [{ category_scores: {} }] });
  }
  if (endpoint.origin === "https://api.openai.com" && endpoint.pathname === "/v1/images/generations") {
    if (JSON.parse(init.body).prompt.includes("fixture generation failure")) {
      return Response.json({ error: { message: "Fixture provider failure" } }, { status: 502 });
    }
    return Response.json({ data: [{ b64_json: process.env.DOROLAND_TEST_AI_PNG }] });
  }
  throw new Error("Unexpected HTTP test provider endpoint");
};
