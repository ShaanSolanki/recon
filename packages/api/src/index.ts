import { ContextInputSchema, createJsonlStore, createLlmFromEnv, createRecon } from "@recon/core";
import express from "express";
import { z } from "zod";

const PORT = Number(process.env.RECON_API_PORT ?? 4310);
const store = createJsonlStore();
const recon = createRecon({ llm: createLlmFromEnv(), store });

const AskBodySchema = z.object({ question: z.string().min(1), context: ContextInputSchema.optional() });

const app = express();
app.use(express.json());

app.get("/api/decisions", (_req, res) => {
  res.json(store.list());
});

app.get("/api/decisions/:id", (req, res) => {
  const decision = store.get(req.params.id);
  if (!decision) return res.status(404).json({ error: "decision not found" });
  res.json(decision);
});

app.get("/api/policies", (_req, res) => {
  res.json(recon.policies);
});

app.post("/api/ask", async (req, res) => {
  const body = AskBodySchema.safeParse(req.body);
  if (!body.success) return res.status(400).json({ error: z.prettifyError(body.error) });
  const decision = await recon.ask({ text: body.data.question, context: body.data.context, via: "ui" });
  res.status(201).json(decision);
});

app.listen(PORT, () => {
  console.log(`Recon API on http://localhost:${PORT}`);
});
