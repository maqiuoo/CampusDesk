import { z } from "zod";
import { mkdirSync, writeFileSync } from "node:fs";
import { operations, createOrg, join } from "../src/shared/schema";
import { exportInput, exportJob, transferInput } from "../src/shared/exports";
const paths: Record<string, object> = {};
for (const [op, schema] of Object.entries({
  ...operations,
  groups: z.union([createOrg, join]),
})) {
  const path = op === "groups" ? "/groups" : "/{org}/" + op;
  const parameters =
    op === "groups"
      ? []
      : [
          {
            in: "path",
            name: "org",
            required: true,
            schema: { type: "string" },
          },
          {
            in: "header",
            name: "Idempotency-Key",
            required: true,
            schema: { type: "string", format: "uuid" },
          },
        ];
  paths[path] = {
    post: {
      operationId: op,
      parameters,
      requestBody: {
        required: true,
        content: {
          "application/json": {
            schema: z.toJSONSchema(schema, { io: "input" }),
          },
        },
      },
      responses: {
        200: {
          description: "OK",
          content: {
            "application/json": {
              schema: { type: "object", additionalProperties: true },
            },
          },
        },
        default: {
          description: "Problem Details",
          content: {
            "application/problem+json": {
              schema: {
                type: "object",
                properties: {
                  code: { type: "string" },
                  status: { type: "integer" },
                  requestId: { type: "string" },
                },
              },
            },
          },
        },
      },
    },
  };
}
for (const op of [
  "workspace",
  "requests",
  "reservations",
  "calendar",
  "qr",
  "files",
]) {
  const path = "/{org}/" + op;
  paths[path] = {
    ...paths[path],
    get: {
      parameters: [
        { in: "path", name: "org", required: true, schema: { type: "string" } },
        ...(
          {
            requests: ["cursor", "limit", "status", "q"],
            reservations: ["cursor", "limit", "status"],
            qr: ["id", "base"],
            files: ["id", "file"],
          }[op] ?? []
        ).map((name) => ({ in: "query", name, schema: { type: "string" } })),
      ],
      responses: { 200: { description: "OK" } },
    },
  };
}
const org = {
  in: "path",
  name: "org",
  required: true,
  schema: { type: "string" },
};
const uuid = { type: "string", format: "uuid" };
const job = { $ref: "#/components/schemas/BudgetExport" };
const problem = {
  description:
    "400 invalid · 401 login · 403 forbidden · 404 not_found · 409 not_ready / idempotency_conflict · 422 no_budget · 429 daily_limit · 503 unavailable",
  content: {
    "application/problem+json": {
      schema: {
        type: "object",
        required: ["code", "status", "requestId"],
        properties: {
          code: { type: "string" },
          status: { type: "integer" },
          requestId: { type: "string" },
        },
      },
    },
  },
};
const description =
  "Better Auth session cookie. Active Owner or Admin. Only the creator can access a report within 24 hours.";
const reports = "/{org}/exports";
paths["/{org}/transfers"] = {
  post: {
    operationId: "transferBudget",
    description:
      "Owner or Admin. Move available JPY between distinct categories in the same fiscal year. Reusing a key with the same member and payload returns the original receipt.",
    parameters: [
      org,
      { in: "header", name: "Idempotency-Key", required: true, schema: uuid },
    ],
    requestBody: {
      required: true,
      content: {
        "application/json": { schema: z.toJSONSchema(transferInput) },
      },
    },
    responses: {
      200: {
        description: "Transfer receipt",
        content: {
          "application/json": {
            schema: {
              type: "object",
              required: ["id"],
              properties: { id: uuid },
            },
          },
        },
      },
      default: {
        ...problem,
        description:
          "400 invalid · 401 login · 403 forbidden · 404 not_found · 409 budget / allocation_limit / idempotency_conflict · 422 different_year · 503 unavailable",
      },
    },
  },
};
paths[reports] = {
  post: {
    operationId: "createBudgetExport",
    description:
      description +
      " Same-origin JSON. Up to 20 jobs per member and group in 24 hours. Reuse a UUID for retries of the same year.",
    parameters: [
      org,
      { in: "header", name: "Idempotency-Key", required: true, schema: uuid },
    ],
    requestBody: {
      required: true,
      content: { "application/json": { schema: z.toJSONSchema(exportInput) } },
    },
    responses: {
      202: {
        description: "Accepted",
        content: { "application/json": { schema: job } },
      },
      default: problem,
    },
  },
  get: {
    operationId: "listBudgetExports",
    description,
    parameters: [
      org,
      {
        in: "query",
        name: "year",
        schema: { type: "integer", minimum: 1900, maximum: 9999 },
      },
      {
        in: "query",
        name: "limit",
        schema: { type: "integer", minimum: 1, maximum: 20, default: 10 },
      },
      {
        in: "query",
        name: "offset",
        schema: { type: "integer", minimum: 0, maximum: 20, default: 0 },
      },
    ],
    responses: {
      200: {
        description: "Newest first",
        content: {
          "application/json": { schema: { type: "array", items: job } },
        },
      },
      default: problem,
    },
  },
};
for (const action of ["file", "events"]) {
  const events = action === "events";
  paths[reports + "/{id}/" + action] = {
    get: {
      operationId: events ? "watchBudgetExport" : "downloadBudgetExport",
      description,
      parameters: [
        org,
        { in: "path", name: "id", required: true, schema: uuid },
      ],
      responses: {
        200: events
          ? {
              description:
                "Each data event contains a BudgetExport JSON snapshot. Reconnect for the latest state. Close on ready or failed.",
              content: { "text/event-stream": { schema: { type: "string" } } },
            }
          : {
              description: "UTF-8 CSV with BOM, amounts in JPY",
              content: { "text/csv": { schema: { type: "string" } } },
            },
        default: problem,
      },
    },
  };
}
mkdirSync("docs/04-api", { recursive: true });
writeFileSync(
  "docs/04-api/openapi.json",
  JSON.stringify(
    {
      openapi: "3.1.0",
      info: { title: "CampusDesk", version: "1.0" },
      servers: [{ url: "/api/v1" }],
      components: { schemas: { BudgetExport: z.toJSONSchema(exportJob) } },
      paths,
    },
    null,
    2,
  ) + "\n",
);
