import { describe, expect, it } from "vitest";

import { maskPii, maskPiiDeep } from "./pii-masking";
import { containsPiiPlaceholder } from "./pii-placeholders";

/**
 * Example identifiers are published test values (Skatteverket, Skatteetaten,
 * DVV, bank IBAN examples, card-network test numbers), not real people.
 */

describe("maskPii", () => {
  it.each([
    ["Swedish personnummer, 10 digits", "121212-1212"],
    ["Swedish personnummer, no separator", "1212121212"],
    ["Swedish personnummer, 12 digits", "19121212-1212"],
    ["Swedish personnummer, 12 digits no separator", "191212121212"],
    ["Swedish personnummer, centenarian", "121212+1212"],
    ["Swedish samordningsnummer", "701063-2391"],
    ["Norwegian fødselsnummer", "15076500565"],
    ["Norwegian fødselsnummer, spaced", "150765 00565"],
    ["Finnish henkilötunnus", "131052-308T"],
    ["Danish CPR", "010190-1234"],
    ["Icelandic kennitala", "120174-3399"],
    ["Icelandic kennitala, no separator", "1201743399"],
    ["Latvian personas kods", "161175-19997"],
    ["Latvian personas kods, new format", "321234-56789"],
  ])("masks a %s", (_label, id) => {
    const result = maskPii(`Mitt nummer är ${id}, tack.`);
    expect(result.text).toBe("Mitt nummer är [PERSONAL_ID], tack.");
    expect(result.counts).toEqual({ personalId: 1 });
  });

  it.each([
    "anna.svensson@example.se",
    "anna.svensson+forms@sub.example.co.uk",
    "jörg@exämple.de",
  ])("masks the email %s", (email) => {
    const result = maskPii(`Skriv till ${email} så svarar jag.`);
    expect(result.text).toBe("Skriv till [EMAIL] så svarar jag.");
    expect(result.counts).toEqual({ email: 1 });
  });

  it.each([
    "+46 70 123 45 67",
    "+46701234567",
    "070-123 45 67",
    "0701234567",
    "08-123 456 78",
    "+47 912 34 567",
    "+358 40 1234567",
    "+45 12 34 56 78",
    "+371 2123 4567",
  ])("masks the phone number %s", (phone) => {
    const result = maskPii(`Ring ${phone} efter lunch.`);
    expect(result.text).toBe("Ring [PHONE] efter lunch.");
    expect(result.counts).toEqual({ phone: 1 });
  });

  it.each([
    "SE45 5000 0000 0583 9825 7466",
    "SE4550000000058398257466",
    "GB82 WEST 1234 5698 7654 32",
    "DE89 3704 0044 0532 0130 00",
    "FI21 1234 5600 0007 85",
  ])("masks the IBAN %s", (iban) => {
    const result = maskPii(`Konto: ${iban}.`);
    expect(result.text).toBe("Konto: [IBAN].");
    expect(result.counts).toEqual({ iban: 1 });
  });

  it("stops an IBAN at the last group that validates", () => {
    expect(maskPii("SE45 5000 0000 0583 9825 7466 AND MORE").text).toBe(
      "[IBAN] AND MORE",
    );
  });

  it.each(["4111 1111 1111 1111", "5555-5555-5555-4444", "5555555555554444"])(
    "masks the card number %s",
    (card) => {
      const result = maskPii(`Kort ${card} gick ut.`);
      expect(result.text).toBe("Kort [CARD] gick ut.");
      expect(result.counts).toEqual({ card: 1 });
    },
  );

  it.each([
    // Pasted card details: number, expiry, CVC.
    ["Kort 4111 1111 1111 1111 12/27 123", "Kort [CARD] 12/27 123"],
    // Table columns joined by single spaces in extracted PDF/DOCX text.
    ["070-123 45 67 08-123 456 78", "[PHONE] [PHONE]"],
    ["Tel 0701234567 0812345678", "Tel [PHONE] [PHONE]"],
    ["Anna 070-123 45 67 3 barn", "Anna [PHONE] 3 barn"],
    // Separators Word documents produce.
    ["070-123\u00a045\u00a067", "[PHONE]"],
    ["811218\u20139876", "[PERSONAL_ID]"],
    ["811218\u20119876", "[PERSONAL_ID]"],
    ["811218 9876", "[PERSONAL_ID]"],
    ["SE45\u00a05000\u00a00000\u00a00583\u00a09825\u00a07466", "[IBAN]"],
    // Other common shapes.
    ["(08) 123 456 78", "[PHONE]"],
    ["0046 70 123 45 67", "[PHONE]"],
    ["anna.o'brien@example.com", "[EMAIL]"],
  ])("masks %j as %j", (text, expected) => {
    expect(maskPii(text).text).toBe(expected);
  });

  it("masks several identifiers and counts each kind", () => {
    const result = maskPii(
      "Anna (121212-1212, anna@example.se) och Bo (bo@example.se), tel 070-123 45 67.",
    );
    expect(result.text).toBe(
      "Anna ([PERSONAL_ID], [EMAIL]) och Bo ([EMAIL]), tel [PHONE].",
    );
    expect(result.counts).toEqual({ personalId: 1, email: 2, phone: 1 });
  });

  it.each([
    ["a personnummer with a bad check digit", "1212121213"],
    ["a card number with a bad check digit", "4111 1111 1111 1112"],
    ["an IBAN with a bad check digit", "SE46 5000 0000 0583 9825 7466"],
    // The inner 16 digits pass Luhn; they must not be read as a card.
    ["a card-shaped run inside a longer number", "SE00 4111 1111 1111 1111"],
    ["an organisationsnummer", "556703-7485"],
    ["an ISO date", "2024-01-15"],
    ["a dotted date", "15.01.2024"],
    ["a slashed date", "15/01/2024"],
    ["a year range", "2019–2024"],
    ["a version", "Next.js 16.0.1"],
    ["an amount", "1 500 000 kr"],
    ["an amount in euro", "€ 25 000"],
    ["a large amount", "SEK 10 000 000"],
    ["a regulation number", "förordning (EU) 2016/679"],
    ["an AI Act reference", "Regulation (EU) 2024/1689, Article 6(1)(a)"],
    ["a standard", "ISO/IEC 27001:2022"],
    ["a section reference", "3 kap. 12 §"],
    ["a percentage", "45 %"],
    ["an invalid 11-digit number", "12345678901"],
    ["opening hours", "Öppet 0800-1700 vardagar"],
    ["a time span", "kl. 0830-1630"],
    ["an order number", "ordernr 0012345678"],
    ["a zero-filled reference", "Ref 0000 0000 0000 0"],
    ["digits in a URL", "https://example.se/sok?id=0701234567"],
    ["a timestamped filename", "IMG_202403151430.jpg"],
    ["a dated filename", "rapport_20240315-1430.pdf"],
    ["a Norwegian case number", "Journalpost 2024/012345-12"],
    ["an RF payment reference", "RF18 5390 0754 7034"],
    ["a Swedish OCR reference", "OCR 1234567890128"],
    ["an 11-digit number starting with 32", "32012345678"],
    ["a placeholder", "[EMAIL] och [PERSONAL_ID]"],
  ])("leaves %s alone", (_label, text) => {
    const result = maskPii(text);
    expect(result.text).toBe(text);
    expect(result.counts).toEqual({});
  });
});

describe("maskPiiDeep", () => {
  it("masks strings inside objects and arrays and sums the counts", () => {
    const result = maskPiiDeep({
      name: "Anna",
      contact: "anna@example.se",
      notes: ["ring 070-123 45 67", "bo@example.se"],
      nested: { id: "121212-1212", consent: true, score: 3 },
    });

    expect(result.value).toEqual({
      name: "Anna",
      contact: "[EMAIL]",
      notes: ["ring [PHONE]", "[EMAIL]"],
      nested: { id: "[PERSONAL_ID]", consent: true, score: 3 },
    });
    expect(result.counts).toEqual({ email: 2, phone: 1, personalId: 1 });
  });

  it("returns values without identifiers unchanged", () => {
    const input = { a: "hej", b: [1, "två"], c: null };
    expect(maskPiiDeep(input)).toEqual({ value: input, counts: {} });
  });
});

describe("containsPiiPlaceholder", () => {
  it.each([
    ["[EMAIL]", true],
    ["Kontakt: [PHONE]", true],
    [["a", "[PERSONAL_ID]"], true],
    ["[NOT_A_PLACEHOLDER]", false],
    ["vanlig text", false],
    [["a", "b"], false],
    [true, false],
  ])("%j → %s", (value, expected) => {
    expect(containsPiiPlaceholder(value)).toBe(expected);
  });
});
