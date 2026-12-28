const inrWholeFormatter = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 0,
});

const inrExactFormatter = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/**
 * Formats integer paise into Indian Rupee currency string (`₹1,250` or `₹1,250.50`).
 * Never uses floating-point arithmetic for storage or balance calculation.
 */
export function formatInrFromPaise(
  amountInPaise: number,
  options: { showZeroPaise?: boolean } = {}
): string {
  if (!Number.isFinite(amountInPaise) || !Number.isInteger(amountInPaise)) {
    throw new Error(
      `Expected integer paise amount, received: ${String(amountInPaise)}`
    );
  }

  const rupees = amountInPaise / 100;
  const hasFractionalPaise = amountInPaise % 100 !== 0;

  if (hasFractionalPaise || options.showZeroPaise) {
    return inrExactFormatter.format(rupees);
  }

  return inrWholeFormatter.format(rupees);
}

/**
 * Converts a rupee input string or number (up to 2 decimal places) to integer paise.
 */
export function parseRupeesToPaise(rupeesInput: string | number): number {
  const normalized =
    typeof rupeesInput === "number"
      ? rupeesInput.toFixed(2)
      : rupeesInput.trim().replace(/,/g, "");

  if (!/^-?\d+(\.\d{1,2})?$/.test(normalized)) {
    throw new Error(`Invalid INR amount: "${String(rupeesInput)}"`);
  }

  const isNegative = normalized.startsWith("-");
  const unsigned = isNegative ? normalized.slice(1) : normalized;
  const [wholePart, decimalPart = ""] = unsigned.split(".");
  const paise =
    Number.parseInt(wholePart, 10) * 100 +
    Number.parseInt(decimalPart.padEnd(2, "0"), 10);

  return isNegative ? -paise : paise;
}
