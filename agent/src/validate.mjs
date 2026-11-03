/**
 * 轻量 JSON Schema 校验（只实现本实验工具用到的子集）：
 * type / required / properties / enum / minimum / maximum / maxLength / pattern /
 * minItems / maxItems / items / additionalProperties:false
 *
 * 返回的 errors 是给模型和日志看的中文说明，不是抛异常。
 */

const TYPE_CHECK = {
  string: (v) => typeof v === "string",
  number: (v) => typeof v === "number" && Number.isFinite(v),
  integer: (v) => Number.isInteger(v),
  boolean: (v) => typeof v === "boolean",
  array: (v) => Array.isArray(v),
  object: (v) => v !== null && typeof v === "object" && !Array.isArray(v)
};

const typeName = (v) => {
  if (v === null) return "null";
  if (Array.isArray(v)) return "array";
  return typeof v;
};

function checkValue(schema, value, field, errors) {
  if (schema.type) {
    const ok = TYPE_CHECK[schema.type]?.(value);
    if (!ok) {
      errors.push(`${field} 应为 ${schema.type}，实际是 ${typeName(value)}`);
      return;
    }
  }
  if (schema.enum && !schema.enum.includes(value)) {
    errors.push(`${field} 只能是 ${schema.enum.join(" / ")} 之一，实际是 ${JSON.stringify(value)}`);
    return;
  }
  if (typeof value === "number") {
    if (schema.minimum !== undefined && value < schema.minimum) {
      errors.push(`${field} 不能小于 ${schema.minimum}，实际是 ${value}`);
    }
    if (schema.maximum !== undefined && value > schema.maximum) {
      errors.push(`${field} 不能大于 ${schema.maximum}，实际是 ${value}`);
    }
  }
  if (typeof value === "string") {
    if (schema.maxLength !== undefined && value.length > schema.maxLength) {
      errors.push(`${field} 长度不能超过 ${schema.maxLength} 字符，实际是 ${value.length}`);
    }
    if (schema.pattern && !new RegExp(schema.pattern).test(value)) {
      errors.push(`${field} 不符合格式要求（${schema.pattern}），实际是 ${JSON.stringify(value)}`);
    }
  }
  if (Array.isArray(value)) {
    if (schema.minItems !== undefined && value.length < schema.minItems) {
      errors.push(`${field} 至少需要 ${schema.minItems} 项，实际是 ${value.length}`);
    }
    if (schema.maxItems !== undefined && value.length > schema.maxItems) {
      errors.push(`${field} 最多允许 ${schema.maxItems} 项，实际是 ${value.length}`);
    }
    if (schema.items) {
      value.forEach((item, i) => checkValue(schema.items, item, `${field}[${i}]`, errors));
    }
  }
  if (schema.type === "object" && schema.properties) {
    checkObject(schema, value, field, errors);
  }
}

function checkObject(schema, value, field, errors) {
  const props = schema.properties ?? {};
  for (const key of schema.required ?? []) {
    if (value[key] === undefined || value[key] === null) {
      errors.push(`缺少必填字段 ${field === "参数" ? "" : field + "."}${key}`);
    }
  }
  for (const [key, subSchema] of Object.entries(props)) {
    if (value[key] === undefined) continue;
    checkValue(subSchema, value[key], `${field === "参数" ? "" : field + "."}${key}`, errors);
  }
  if (schema.additionalProperties === false) {
    for (const key of Object.keys(value)) {
      if (!(key in props)) errors.push(`出现未声明字段 ${field === "参数" ? "" : field + "."}${key}`);
    }
  }
}

/**
 * @param {object} schema 工具的 input schema
 * @param {unknown} args 模型给出的参数（已 JSON.parse）
 * @returns {{ok:boolean, errors:string[], value:object}}
 */
export function validateArgs(schema, args) {
  const errors = [];
  if (args === null || typeof args !== "object" || Array.isArray(args)) {
    errors.push(`参数必须是一个 JSON 对象，实际是 ${typeName(args)}`);
    return { ok: false, errors, value: {} };
  }
  checkObject(schema, args, "参数", errors);
  return { ok: errors.length === 0, errors, value: args };
}

/** 把 schema 压成一行摘要，用于报告里的工具接口表 */
export function summarizeSchema(schema) {
  const props = schema.properties ?? {};
  return Object.entries(props)
    .map(([key, s]) => {
      const required = (schema.required ?? []).includes(key);
      let desc = `${key}:${s.type ?? "any"}${required ? "（必填）" : "（可选）"}`;
      if (s.enum) desc += `{${s.enum.join("|")}}`;
      if (s.minimum !== undefined || s.maximum !== undefined) {
        desc += `[${s.minimum ?? "-∞"},${s.maximum ?? "+∞"}]`;
      }
      if (s.maxLength !== undefined) desc += `≤${s.maxLength}字`;
      return desc;
    })
    .join("；");
}