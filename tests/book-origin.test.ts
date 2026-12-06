import { primaryBookOriginCountryId } from "../src/book-origin";

function assertEqual(actual: unknown, expected: unknown, message: string): void {
  if (actual !== expected) throw new Error(`${message}: expected ${String(expected)}, received ${String(actual)}`);
}

const claim = (id: string) => ({ mainsnak: { datavalue: { value: { id } } } });

assertEqual(
  primaryBookOriginCountryId({ P495: [claim("Q39"), claim("Q183")], P17: [claim("Q17")] }),
  "Q39",
  "The first country-of-origin claim should be used"
);
assertEqual(
  primaryBookOriginCountryId({ P17: [claim("Q183")] }),
  "Q183",
  "Country claims should be used when country of origin is absent"
);
assertEqual(primaryBookOriginCountryId({ P495: [{}] }), undefined, "Claims without entity IDs should be ignored");

console.log("Book origin tests passed.");
