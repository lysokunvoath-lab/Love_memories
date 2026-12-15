export function getErrorMessage(error) {
  if (error instanceof Error) return error.message;
  if (typeof error === "object" && error !== null) {
    const fields = ["message", "code", "details", "hint"]
      .filter(field => typeof error[field] === "string" && error[field])
      .map(field => `${field}: ${error[field]}`);
    return fields.length > 0 ? fields.join(" — ") : JSON.stringify(error);
  }
  return String(error);
}
