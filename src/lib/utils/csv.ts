import { getIstDateString } from "@/lib/format/date";

export const UTF8_BOM = "\uFEFF";

export type StudentCsvColumnKey =
  | "studentCode"
  | "fullName"
  | "parentName"
  | "parentPhone"
  | "parentEmail"
  | "studentPhone"
  | "dateOfBirth"
  | "gender"
  | "address"
  | "enrollmentDate"
  | "monthlyFeeInr"
  | "batchName"
  | "status"
  | "notes";

export interface StudentCsvColumnDefinition {
  key: StudentCsvColumnKey;
  exportHeader: string;
  requiredOnImport: boolean;
  importAliases: readonly string[];
}

export const STUDENT_CSV_COLUMNS: readonly StudentCsvColumnDefinition[] = [
  {
    key: "studentCode",
    exportHeader: "Student ID",
    requiredOnImport: false,
    importAliases: [
      "student id",
      "student code",
      "student_code",
      "id",
      "code",
      "roll no",
      "admission no",
    ],
  },
  {
    key: "fullName",
    exportHeader: "Full Name",
    requiredOnImport: true,
    importAliases: ["full name", "full_name", "student name", "name"],
  },
  {
    key: "parentName",
    exportHeader: "Parent Name",
    requiredOnImport: true,
    importAliases: [
      "parent name",
      "parent_name",
      "guardian name",
      "parent guardian name",
      "parent or guardian",
    ],
  },
  {
    key: "parentPhone",
    exportHeader: "Parent Phone",
    requiredOnImport: true,
    importAliases: [
      "parent phone",
      "parent_phone",
      "parent mobile",
      "guardian phone",
      "phone",
      "mobile",
      "whatsapp",
    ],
  },
  {
    key: "parentEmail",
    exportHeader: "Parent Email",
    requiredOnImport: false,
    importAliases: ["parent email", "parent_email", "email", "guardian email"],
  },
  {
    key: "studentPhone",
    exportHeader: "Student Phone",
    requiredOnImport: false,
    importAliases: ["student phone", "student_phone", "student mobile"],
  },
  {
    key: "dateOfBirth",
    exportHeader: "Date of Birth",
    requiredOnImport: false,
    importAliases: ["date of birth", "date_of_birth", "dob", "birth date"],
  },
  {
    key: "gender",
    exportHeader: "Gender",
    requiredOnImport: false,
    importAliases: ["gender", "sex"],
  },
  {
    key: "address",
    exportHeader: "Address",
    requiredOnImport: false,
    importAliases: ["address", "home address"],
  },
  {
    key: "enrollmentDate",
    exportHeader: "Enrollment Date",
    requiredOnImport: false,
    importAliases: [
      "enrollment date",
      "enrollment_date",
      "joined date",
      "joining date",
    ],
  },
  {
    key: "monthlyFeeInr",
    exportHeader: "Monthly Fee (INR)",
    requiredOnImport: false,
    importAliases: [
      "monthly fee (inr)",
      "monthly fee inr",
      "monthly_fee_inr",
      "monthly fee",
      "fee",
      "fee (inr)",
      "tuition fee",
    ],
  },
  {
    key: "batchName",
    exportHeader: "Batch Name",
    requiredOnImport: false,
    importAliases: ["batch name", "batch_name", "batch"],
  },
  {
    key: "status",
    exportHeader: "Status",
    requiredOnImport: false,
    importAliases: ["status"],
  },
  {
    key: "notes",
    exportHeader: "Notes",
    requiredOnImport: false,
    importAliases: ["notes", "remarks"],
  },
] as const;

export const STUDENT_CSV_EXPORT_HEADERS: readonly string[] =
  STUDENT_CSV_COLUMNS.map((col) => col.exportHeader);

const FORMULA_TRIGGER_REGEX = /^(?:[=+\-@\t\r]|[\s\u00A0]+[=+\-@])/;

export function stripUtf8Bom(text: string): string {
  return text.startsWith(UTF8_BOM) ? text.slice(1) : text;
}

export function prependUtf8Bom(csvText: string): string {
  return csvText.startsWith(UTF8_BOM) ? csvText : `${UTF8_BOM}${csvText}`;
}

/**
 * Normalizes a CSV column header for flexible matching without altering data cells.
 */
export function normalizeCsvHeader(rawHeader: string): string {
  return stripUtf8Bom(rawHeader)
    .trim()
    .toLowerCase()
    .replace(/[/_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const ALIAS_LOOKUP: ReadonlyMap<string, StudentCsvColumnKey> = (() => {
  const map = new Map<string, StudentCsvColumnKey>();
  for (const col of STUDENT_CSV_COLUMNS) {
    map.set(normalizeCsvHeader(col.exportHeader), col.key);
    for (const alias of col.importAliases) {
      map.set(normalizeCsvHeader(alias), col.key);
    }
  }
  return map;
})();

export function mapCsvHeaderToStudentColumn(
  rawHeader: string
): StudentCsvColumnKey | null {
  return ALIAS_LOOKUP.get(normalizeCsvHeader(rawHeader)) ?? null;
}

/**
 * Maps a parsed CSV key/value object to canonical StudentCsvColumnKey fields.
 * Never mutates cell values silently.
 */
export function mapCsvRecordToStudentFields(
  rawRecord: Readonly<Record<string, string>>
): Partial<Record<StudentCsvColumnKey, string>> {
  const mapped: Partial<Record<StudentCsvColumnKey, string>> = {};
  for (const [header, value] of Object.entries(rawRecord)) {
    const key = mapCsvHeaderToStudentColumn(header);
    if (key && mapped[key] === undefined) {
      mapped[key] = value;
    }
  }
  return mapped;
}

/**
 * Detects values that spreadsheet software (Excel, LibreOffice, Google Sheets)
 * could interpret as formulas when opened directly.
 */
export function isDangerousCsvFormula(value: string): boolean {
  if (!value) return false;
  return FORMULA_TRIGGER_REGEX.test(value);
}

/**
 * Neutralizes spreadsheet formula injection by prefixing `'`.
 * Already-escaped leading `'` values are returned unchanged.
 */
export function neutralizeCsvFormula(value: string): string {
  if (!value || value.startsWith("'")) {
    return value;
  }
  return isDangerousCsvFormula(value) ? `'${value}` : value;
}

export function escapeCsvField(
  value: string | number | null | undefined,
  options: { neutralizeFormulas?: boolean } = {}
): string {
  if (value === null || value === undefined) {
    return "";
  }

  const raw = String(value);
  const safe =
    options.neutralizeFormulas === false ? raw : neutralizeCsvFormula(raw);

  if (/[",\r\n]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }

  return safe;
}

export interface SerializeCsvOptions {
  includeBom?: boolean;
  neutralizeFormulas?: boolean;
  lineEnding?: "\r\n" | "\n";
}

export function serializeCsv(
  headers: readonly string[],
  rows: ReadonlyArray<ReadonlyArray<string | number | null | undefined>>,
  options: SerializeCsvOptions = {}
): string {
  const {
    includeBom = true,
    neutralizeFormulas = true,
    lineEnding = "\r\n",
  } = options;

  const lines: string[] = [
    headers
      .map((header) => escapeCsvField(header, { neutralizeFormulas }))
      .join(","),
    ...rows.map((row) =>
      headers
        .map((_, idx) => escapeCsvField(row[idx], { neutralizeFormulas }))
        .join(",")
    ),
  ];

  const body = lines.join(lineEnding);
  return includeBom ? prependUtf8Bom(body) : body;
}

export interface ParsedCsvResult {
  headers: string[];
  rows: string[][];
  objects: Record<string, string>[];
}

/**
 * RFC 4180 CSV parser preserving UTF-8 / Tamil Unicode, commas, escaped quotes,
 * embedded newlines, and empty fields without silently modifying values.
 */
export function parseCsvText(csvText: string): ParsedCsvResult {
  const source = stripUtf8Bom(csvText);
  if (source.length === 0) {
    return { headers: [], rows: [], objects: [] };
  }

  const parsedRows: string[][] = [];
  let currentRow: string[] = [];
  let currentField = "";
  let inQuotes = false;

  for (let i = 0; i < source.length; i += 1) {
    const ch = source[i];

    if (inQuotes) {
      if (ch === '"') {
        if (source[i + 1] === '"') {
          currentField += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        currentField += ch;
      }
      continue;
    }

    if (ch === '"') {
      if (currentField.length === 0) {
        inQuotes = true;
      } else {
        // Non-leading quote in unquoted field kept verbatim
        currentField += ch;
      }
      continue;
    }

    if (ch === ",") {
      currentRow.push(currentField);
      currentField = "";
      continue;
    }

    if (ch === "\r" || ch === "\n") {
      if (ch === "\r" && source[i + 1] === "\n") {
        i += 1;
      }
      currentRow.push(currentField);
      parsedRows.push(currentRow);
      currentRow = [];
      currentField = "";
      continue;
    }

    currentField += ch;
  }

  if (inQuotes) {
    throw new Error("Unclosed quoted field in CSV input.");
  }

  // Flush final cell/row unless the input ended cleanly after a line break
  if (currentField.length > 0 || currentRow.length > 0) {
    currentRow.push(currentField);
    parsedRows.push(currentRow);
  }

  const nonEmptyRows = parsedRows.filter(
    (row) => !(row.length === 1 && row[0] === "")
  );

  if (nonEmptyRows.length === 0) {
    return { headers: [], rows: [], objects: [] };
  }

  const headers = nonEmptyRows[0];
  const dataRows = nonEmptyRows.slice(1).map((row) =>
    headers.map((_, colIdx) => row[colIdx] ?? "")
  );

  const objects = dataRows.map((row) => {
    const obj: Record<string, string> = {};
    headers.forEach((header, idx) => {
      if (header) {
        obj[header] = row[idx] ?? "";
      }
    });
    return obj;
  });

  return {
    headers,
    rows: dataRows,
    objects,
  };
}

/**
 * Generates a download filename safe across Windows/macOS/Linux filesystems
 * using the current date in `Asia/Kolkata`.
 */
export function buildSafeCsvFilename(
  prefix: string,
  dateInput: Date | string | number = new Date()
): string {
  const safeSlug = prefix
    .toLowerCase()
    .replace(/\.\.+/g, "-")
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");

  const finalSlug = safeSlug || "feetrack-export";
  const datePart = getIstDateString(dateInput);
  return `${finalSlug}-${datePart}.csv`;
}
