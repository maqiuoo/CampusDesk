import { z } from "zod";
import { mkdirSync, writeFileSync } from "node:fs";
import { operations, createOrg, join } from "../src/shared/schema";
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
mkdirSync("docs/04-api", { recursive: true });
writeFileSync(
  "docs/04-api/openapi.json",
  JSON.stringify(
    {
      openapi: "3.1.0",
      info: { title: "CampusDesk", version: "1.0" },
      servers: [{ url: "/api/v1" }],
      paths,
    },
    null,
    2,
  ) + "\n",
);
