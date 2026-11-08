// Fails when the Prisma schema would create a database name that isn't
// snake_case. Prisma has no global naming setting, so every model needs @@map,
// every enum needs @@map, and every multi-word scalar field needs @map;
// forgetting one silently creates a camelCase table or column.
import { readFileSync } from 'node:fs';

const SCHEMA = process.argv[2] ?? 'prisma/schemas/schema.prisma';
const SNAKE = /^[a-z][a-z0-9]*(_[a-z0-9]+)*$/;

const source = readFileSync(SCHEMA, 'utf8');
const lines = source.split('\n');
const models = new Set(
  [...source.matchAll(/^model\s+(\w+)\s*\{/gm)].map((match) => match[1]),
);
const problems = [];
let block = null;

lines.forEach((raw, index) => {
  const line = raw.replace(/\/\/.*$/, '').trim();
  const at = `${SCHEMA}:${index + 1}`;

  const opening = line.match(/^(model|enum)\s+(\w+)\s*\{/);
  if (opening) {
    block = { kind: opening[1], name: opening[2], mapped: false, at };
    return;
  }
  if (!block) return;

  if (line === '}') {
    if (!block.mapped) {
      problems.push(`${block.at}: ${block.kind} ${block.name} needs @@map("snake_case_name")`);
    }
    block = null;
    return;
  }

  const blockMap = line.match(/^@@map\("([^"]*)"\)/);
  if (blockMap) {
    block.mapped = true;
    if (!SNAKE.test(blockMap[1])) {
      problems.push(`${at}: @@map("${blockMap[1]}") on ${block.name} isn't snake_case`);
    }
    return;
  }

  // Enum values are data, not names, so only models have fields to check.
  if (block.kind !== 'model' || !line || line.startsWith('@@')) return;

  const field = line.match(/^(\w+)\s+([\w.]+)(\[\])?\??(.*)$/);
  if (!field) return;
  const [, name, type, , attributes] = field;
  if (models.has(type)) return; // Relation fields have no column.

  const map = attributes.match(/@map\("([^"]*)"\)/);
  if (map && !SNAKE.test(map[1])) {
    problems.push(`${at}: @map("${map[1]}") on ${block.name}.${name} isn't snake_case`);
  } else if (!map && !SNAKE.test(name)) {
    problems.push(`${at}: ${block.name}.${name} needs @map("${toSnake(name)}")`);
  }
});

function toSnake(name) {
  return name.replace(/([a-z0-9])([A-Z])/g, '$1_$2').toLowerCase();
}

if (problems.length) {
  console.error(`Database names must be snake_case:\n${problems.join('\n')}`);
  process.exit(1);
}
console.log('Schema naming: all database names are snake_case.');
