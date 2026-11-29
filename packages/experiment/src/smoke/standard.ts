import type { Json } from "./suite";

function objectOf(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function meets(options: { expected: Json; actual: unknown }): boolean {
  const { expected, actual } = options;
  if (expected === null || typeof expected !== "object") return expected === actual;
  if (Array.isArray(expected)) {
    return (
      Array.isArray(actual) &&
      expected.length === actual.length &&
      expected.every((item, index) => meets({ expected: item, actual: actual[index] }))
    );
  }
  if (Object.keys(expected).length === 0) return objectOf(actual);
  return Object.entries(expected).every(([key, value]) => {
    if (key === "$contains") {
      return (
        typeof actual === "string" &&
        typeof value === "string" &&
        actual.toLowerCase().includes(value.toLowerCase())
      );
    }
    if (key === "$length") {
      const [min, max] = Array.isArray(value) ? value : [];
      return (
        Array.isArray(actual) &&
        typeof min === "number" &&
        typeof max === "number" &&
        actual.length >= min &&
        actual.length <= max
      );
    }
    if (key === "$includes") {
      return (
        Array.isArray(actual) &&
        Array.isArray(value) &&
        value.every((required) =>
          actual.some((item) => meets({ expected: required, actual: item })),
        )
      );
    }
    return (
      objectOf(actual) &&
      Object.hasOwn(actual, key) &&
      meets({ expected: value, actual: actual[key] })
    );
  });
}
