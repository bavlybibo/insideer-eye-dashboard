import { z } from "zod";

type Node = Record<string, unknown>;
function object(value: unknown): Node {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Unsupported Network schema node");
  return value as Node;
}

// Only the audited A2D6.1 dialect is accepted. This is not a general JSON Schema
// interpreter. Unsupported schema constructs fail compilation, not validation.
export function compileNetworkSchema(node: Node, definitions: Node): z.ZodType {
  const resolve = (input: Node): Node => {
    if (input.$ref === undefined) return input;
    if (typeof input.$ref !== "string" || !input.$ref.startsWith("#/$defs/")) throw new Error("Nonlocal Network schema reference");
    return object(definitions[input.$ref.slice(8)]);
  };
  node = resolve(node);
  const known = new Set(["$ref", "$schema", "$id", "$defs", "title", "description", "type", "const", "enum", "allOf", "oneOf", "properties", "required", "additionalProperties", "unevaluatedProperties", "minLength", "maxLength", "minimum", "maximum", "format", "pattern", "items", "minItems", "maxItems", "maxProperties"]);
  for (const key of Object.keys(node)) if (!known.has(key)) throw new Error(`Unsupported Network schema keyword: ${key}`);
  if (node.const !== undefined) return z.literal(node.const as string);
  if (Array.isArray(node.enum)) {
    if (!node.enum.length || !node.enum.every((value) => typeof value === "string")) throw new Error("Invalid Network enum");
    return z.enum(node.enum as [string, ...string[]]);
  }
  if (node.allOf !== undefined || node.type === "object") {
    const parts = Array.isArray(node.allOf) ? node.allOf.map((part) => resolve(object(part))) : [node];
    const properties: Node = {};
    const required = new Set<string>();
    for (const part of parts) {
      if (part.type !== "object") throw new Error("Unsupported Network allOf composition");
      for (const [key, value] of Object.entries(object(part.properties ?? {}))) {
        if (properties[key] !== undefined) {
          const previous = object(properties[key]);
          const next = object(value);
          if (!Array.isArray(previous.enum) || !previous.enum.includes(next.const)) throw new Error("Incompatible Network property intersection");
        }
        properties[key] = value;
      }
      for (const key of (part.required ?? []) as string[]) required.add(key);
    }
    if (node.additionalProperties && typeof node.additionalProperties === "object") {
      let record = z.record(z.string().refine((value) => !value.includes("\0")), compileNetworkSchema(object(node.additionalProperties), definitions));
      if (typeof node.maxProperties === "number") record = record.refine((value) => Object.keys(value).length <= Number(node.maxProperties));
      return record;
    }
    if (node.additionalProperties !== false && node.unevaluatedProperties !== false) throw new Error("Network concrete object must be closed");
    const shape: Record<string, z.ZodType> = {};
    for (const [key, definition] of Object.entries(properties)) {
      const schema = compileNetworkSchema(object(definition), definitions);
      shape[key] = required.has(key) ? schema : schema.optional();
    }
    return z.strictObject(shape);
  }
  if (node.type === "array") {
    let schema = z.array(compileNetworkSchema(object(node.items), definitions));
    if (typeof node.minItems === "number") schema = schema.min(node.minItems);
    if (typeof node.maxItems === "number") schema = schema.max(node.maxItems);
    return schema;
  }
  if (node.type === "string") {
    let schema = z.string();
    if (typeof node.pattern === "string") schema = schema.regex(new RegExp(node.pattern));
    if (node.format !== undefined && node.format !== "date-time") throw new Error("Unsupported Network string format");
    if (node.format === "date-time") schema = schema.datetime({ offset: true });
    return schema.refine((value) => !value.includes("\0")
      && (typeof node.minLength !== "number" || [...value].length >= node.minLength)
      && (typeof node.maxLength !== "number" || [...value].length <= node.maxLength));
  }
  if (node.type === "integer") {
    let schema = z.number().int().safe();
    if (typeof node.minimum === "number") schema = schema.min(node.minimum);
    if (typeof node.maximum === "number") schema = schema.max(node.maximum);
    return schema;
  }
  if (node.type === "boolean") return z.boolean();
  throw new Error("Unsupported Network schema type");
}
