interface JsonLdProps {
  data: Record<string, unknown>;
}

/**
 * Renders structured JSON-LD metadata safely with `<` escaped to `\u003c`.
 */
export function JsonLd({ data }: JsonLdProps) {
  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{
        __html: JSON.stringify(data).replace(/</g, "\\u003c"),
      }}
    />
  );
}
