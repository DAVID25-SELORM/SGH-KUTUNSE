const words = (value: string) =>
  value.replace(/[._-]+/g, " ").replace(/\bsms\b/gi, "SMS").trim();

const sentence = (value: string) => value.charAt(0).toUpperCase() + value.slice(1);

/** "feedback_campaign.live_test" -> "Feedback campaign: live test" */
export function auditActionLabel(action: string) {
  const [area, ...rest] = action.split(".");
  return rest.length
    ? `${sentence(words(area))}: ${words(rest.join(" "))}`
    : sentence(words(area));
}

/** Hospital time (Africa/Accra); returns the input unchanged if it is not a date. */
export function auditTimeLabel(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Africa/Accra",
  }).format(date);
}
