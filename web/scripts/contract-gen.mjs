// Regenerates src/contract/schema.ts (components.schemas) from server/api/openapi.yaml.
// Run with: pnpm contract:gen. An optional output path writes elsewhere so CI
// can diff freshness without touching the worktree.
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import YAML from 'yaml';

const here = dirname(fileURLToPath(import.meta.url));
const specPath = resolve(here, '../../server/api/openapi.yaml');
const out = resolve(process.argv[2] ?? resolve(here, '../src/contract/schema.ts'));

const IDENT = /^[A-Za-z_$][\w$]*$/;
const key = (name) => (IDENT.test(name) ? name : JSON.stringify(name));

function schemaType(node, indent = '') {
  if (!node || typeof node !== 'object') return 'unknown';
  if (node.$ref) {
    const prefix = '#/components/schemas/';
    if (!node.$ref.startsWith(prefix)) throw new Error(`Unsupported $ref ${node.$ref}`);
    const target = node.$ref.slice(prefix.length);
    let type = `components['schemas'][${JSON.stringify(target)}]`;
    if (node.nullable) type += ' | null';
    return type;
  }

  let type;
  if (Array.isArray(node.allOf) && node.allOf.length > 0) {
    type = node.allOf.map((s) => parenthesizeUnion(schemaType(s, indent), '&')).join(' & ');
  } else if (Array.isArray(node.oneOf) && node.oneOf.length > 0) {
    type = node.oneOf.map((s) => parenthesizeUnion(schemaType(s, indent), '|')).join(' | ');
  } else if (Array.isArray(node.anyOf) && node.anyOf.length > 0) {
    type = node.anyOf.map((s) => parenthesizeUnion(schemaType(s, indent), '|')).join(' | ');
  } else if (Array.isArray(node.enum)) {
    type = node.enum.map((v) => JSON.stringify(v)).join(' | ');
  } else if (Array.isArray(node.type)) {
    type = node.type
      .map((t) => (t === 'null' ? 'null' : schemaType({ ...node, type: t, nullable: false }, indent)))
      .join(' | ');
  } else {
    switch (node.type) {
      case 'null':
        type = 'null';
        break;
      case 'string':
        type = 'string';
        break;
      case 'integer':
      case 'number':
        type = 'number';
        break;
      case 'boolean':
        type = 'boolean';
        break;
      case 'array':
        type = `Array<${schemaType(node.items ?? {}, indent)}>`;
        break;
      case 'object':
      default:
        type = objectType(node, indent);
        break;
    }
  }
  if (node.nullable && !(node.type === 'object' || node.properties || node.allOf)) {
    type = `${type} | null`;
  } else if (node.nullable) {
    type = `${type} | null`;
  }
  return type;
}

function objectType(node, indent) {
  const nextIndent = `${indent}  `;
  const props = node.properties ?? {};
  const required = new Set(node.required ?? []);
  const lines = [];
  for (const [name, prop] of Object.entries(props)) {
    lines.push(`${nextIndent}${key(name)}${required.has(name) ? '' : '?'}: ${schemaType(prop, nextIndent)};`);
  }
  const parts = [];
  if (lines.length > 0) parts.push(`{\n${lines.join('\n')}\n${indent}}`);
  if (node.additionalProperties === true) {
    parts.push('Record<string, unknown>');
  } else if (node.additionalProperties && typeof node.additionalProperties === 'object') {
    const inner = schemaType(node.additionalProperties, indent);
    parts.push(`Record<string, ${inner === 'Record<string, never>' ? 'unknown' : inner}>`);
  }
  if (parts.length === 0) {
    return node.additionalProperties === false ? 'Record<string, never>' : 'Record<string, unknown>';
  }
  return parts.join(' & ');
}

function parenthesizeUnion(text, op) {
  if (op === '&' && text.includes(' | ')) return `(${text})`;
  return text;
}

export function generateSchemaTypes(yamlText) {
  const spec = YAML.parse(yamlText);
  const schemas = spec?.components?.schemas ?? {};
  const entries = Object.entries(schemas).map(
    ([name, def]) => `        ${key(name)}: ${schemaType(def, '        ')};`,
  );
  return (
    `export interface components {\n` +
    `    schemas: {\n` +
    `${entries.join('\n')}\n` +
    `    };\n` +
    `}\n`
  );
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  const header =
    '// GENERATED from server/api/openapi.yaml — do not edit; regenerate with pnpm contract:gen\n';
  writeFileSync(out, header + generateSchemaTypes(readFileSync(specPath, 'utf8')));
}
