/**
 * JSON Schema 归一：把 zod 产出的 draft-07 结构转成 Kotlin / ArkTS 共用的中间表示。
 * 只覆盖跨端域模型需要的基础结构；无法表达的结构降级为 any 并记录告警。
 */

/** 把任意字符串转成 PascalCase 标识符。 */
export function pascal(value) {
  const cleaned = String(value)
    .replace(/[^A-Za-z0-9]+/g, ' ')
    .trim()
  if (cleaned === '') return 'Type'
  const joined = cleaned
    .split(/\s+/)
    .map((part) => part[0].toUpperCase() + part.slice(1))
    .join('')
  return /^[0-9]/.test(joined) ? `T${joined}` : joined
}

/** 把任意字符串转成 camelCase 标识符。 */
export function camel(value) {
  const name = pascal(value)
  const result = name[0].toLowerCase() + name.slice(1)
  return /^[0-9]/.test(result) ? `v${result}` : result
}

/** 把枚举值转成常量名，处理数字开头、符号与重名。 */
export function constantName(value, used) {
  let name = String(value)
    .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
    .replace(/[^A-Za-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .toUpperCase()
  if (name === '') name = 'VALUE'
  if (/^[0-9]/.test(name)) name = `V_${name}`
  let unique = name
  let index = 2
  while (used.has(unique)) {
    unique = `${name}_${index}`
    index += 1
  }
  used.add(unique)
  return unique
}

const primitive = (name) => ({ kind: 'primitive', name })
const ref = (name) => ({ kind: 'ref', name })

/** 新建一次生成的上下文：声明列表、已用类型名与告警。 */
export function createContext() {
  return { declarations: [], used: new Set(), warnings: [] }
}

function claimName(base, ctx) {
  const root = pascal(base)
  let name = root
  let index = 2
  while (ctx.used.has(name)) {
    name = `${root}${index}`
    index += 1
  }
  ctx.used.add(name)
  return name
}

/** 顶层的类型名必须精确匹配契约名，不能加后缀。 */
function claimExact(name, ctx) {
  ctx.used.add(name)
  return name
}

/**
 * 把单个契约 lowering 成 IR。
 * exactName 只由顶层调用传入，保证生成物里的类型名与白名单键名一致。
 */
export function lowerRoot(schema, name, ctx) {
  if (schema.type === 'object' && schema.properties !== undefined) {
    return lowerObject(schema, ctx, name, true)
  }
  if (schema.enum !== undefined) {
    return lowerEnum(schema, ctx, name, true)
  }
  if (schema.anyOf !== undefined || schema.oneOf !== undefined) {
    const result = lowerUnion(schema, ctx, name, true)
    if (result.kind === 'ref') return result
  }
  claimExact(name, ctx)
  const type = lower(schema, ctx, name)
  ctx.declarations.push({ kind: 'alias', name, type })
  return ref(name)
}

function lower(schema, ctx, suggestedName, exactName = false) {
  if (schema === undefined || schema === true || schema === false) return primitive('any')
  if (schema.const !== undefined) return { kind: 'literal', value: schema.const }

  if (schema.$ref !== undefined) {
    ctx.warnings.push(`未解析的 $ref：${schema.$ref}`)
    return primitive('any')
  }

  if (Array.isArray(schema.type)) {
    const nonNull = schema.type.filter((type) => type !== 'null')
    const nullable = nonNull.length !== schema.type.length
    const base = lower({ ...schema, type: nonNull.length === 1 ? nonNull[0] : nonNull }, ctx, suggestedName)
    return nullable ? { kind: 'nullable', inner: base } : base
  }

  if (schema.anyOf !== undefined || schema.oneOf !== undefined) {
    return lowerUnion(schema, ctx, suggestedName, exactName)
  }

  if (schema.enum !== undefined) {
    return lowerEnum(schema, ctx, suggestedName, exactName)
  }

  switch (schema.type) {
    case 'object':
      return lowerObject(schema, ctx, suggestedName, exactName)
    case 'array':
      return {
        kind: 'array',
        item: lower(schema.items ?? {}, ctx, `${suggestedName}Item`),
      }
    case 'string':
      return primitive('string')
    case 'integer':
      return primitive('integer')
    case 'number':
      return primitive('number')
    case 'boolean':
      return primitive('boolean')
    case 'null':
      return primitive('null')
    default:
      if (schema.additionalProperties !== undefined && typeof schema.additionalProperties === 'object') {
        return {
          kind: 'map',
          value: lower(schema.additionalProperties, ctx, `${suggestedName}Value`),
        }
      }
      ctx.warnings.push(`${suggestedName} 的类型无法识别，降级为 any`)
      return primitive('any')
  }
}

function lowerObject(schema, ctx, suggestedName, exactName = false) {
  if (schema.properties === undefined) {
    if (schema.additionalProperties !== undefined && typeof schema.additionalProperties === 'object') {
      return {
        kind: 'map',
        value: lower(schema.additionalProperties, ctx, `${suggestedName}Value`),
      }
    }
    ctx.warnings.push(`${suggestedName} 是没有属性的 object，降级为 any`)
    return primitive('any')
  }

  const name = exactName ? claimExact(suggestedName, ctx) : claimName(suggestedName, ctx)
  const declaration = { kind: 'object', name, fields: [] }
  ctx.declarations.push(declaration)

  const required = new Set(Array.isArray(schema.required) ? schema.required : [])
  const usedFields = new Set()
  for (const [key, property] of Object.entries(schema.properties)) {
    const fieldName = claimField(camel(key), usedFields)
    declaration.fields.push({
      key,
      name: fieldName,
      type: lower(property, ctx, `${name}${pascal(key)}`),
      optional: !required.has(key),
    })
  }
  return ref(name)
}

/** 字段名去重：不同 JSON 键 camel 化后可能撞名。 */
function claimField(base, used) {
  let name = base
  let index = 2
  while (used.has(name)) {
    name = `${base}${index}`
    index += 1
  }
  used.add(name)
  return name
}

function lowerEnum(schema, ctx, suggestedName, exactName = false) {
  const values = schema.enum
  if (Array.isArray(values) && values.every((value) => typeof value === 'string')) {
    const name = exactName ? claimExact(suggestedName, ctx) : claimName(suggestedName, ctx)
    const used = new Set()
    ctx.declarations.push({
      kind: 'enum',
      name,
      values: values.map((value) => ({ value, name: constantName(value, used) })),
    })
    return ref(name)
  }
  // 数字枚举在两种语言里都没有稳定的序列化语义，按基础数值处理。
  return primitive(schema.type === 'integer' ? 'integer' : 'number')
}

/** 找出每个分支都带同一个 const 属性的判别字段。 */
function findDiscriminator(branches) {
  const [first] = branches
  if (first?.properties === undefined) return null
  for (const key of Object.keys(first.properties)) {
    const holds = branches.every(
      (branch) =>
        branch.properties !== undefined &&
        branch.properties[key] !== undefined &&
        branch.properties[key].const !== undefined,
    )
    if (holds) return key
  }
  return null
}

function variantSuffix(value) {
  if (value === true) return 'True'
  if (value === false) return 'False'
  if (typeof value === 'number') return `N${value}`
  return pascal(String(value))
}

function lowerUnion(schema, ctx, suggestedName, exactName = false) {
  const branches = schema.anyOf ?? schema.oneOf
  const nonNull = branches.filter((branch) => branch.type !== 'null')
  if (nonNull.length === 1) {
    const inner = lower(nonNull[0], ctx, suggestedName, exactName)
    return nonNull.length === branches.length ? inner : { kind: 'nullable', inner }
  }

  const discriminator = findDiscriminator(nonNull)
  if (discriminator !== null) {
    const name = exactName ? claimExact(suggestedName, ctx) : claimName(suggestedName, ctx)
    const variants = nonNull.map((branch) => {
      const value = branch.properties[discriminator].const
      const variantName = `${name}${variantSuffix(value)}`
      const type = lowerObject(branch, ctx, variantName, true)
      return { value, type }
    })
    ctx.declarations.push({ kind: 'union', name, discriminator, variants })
    return ref(name)
  }

  ctx.warnings.push(`${suggestedName} 是无判别联合，降级为 any`)
  return primitive('any')
}
