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

const FORMULA_TRIGGER_REGEX =
  /^(?:[=+\-@\t\r]|[\s\u0000-\u0020\u00A0]+[=+\-@])/;
const EXCEL_FORMULA_GUARD_PREFIX_REGEX =
  /^'(?:[=+\-@\t\r]|[\s\u0000-\u0020\u00A0]+[=+\-@])/;
const UNSAFE_OBJECT_KEYS = new Set(["__proto__", "constructor", "prototype"]);

export class CsvValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CsvValidationError";
  }
}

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

const COLUMN_BY_KEY: ReadonlyMap<
  StudentCsvColumnKey,
  StudentCsvColumnDefinition
> = new Map(STUDENT_CSV_COLUMNS.map((col) => [col.key, col]));

export function isUnsafeCsvHeaderKey(rawHeader: string): boolean {
  return UNSAFE_OBJECT_KEYS.has(stripUtf8Bom(rawHeader).trim().toLowerCase());
}

export function mapCsvHeaderToStudentColumn(
  rawHeader: string
): StudentCsvColumnKey | null {
  if (isUnsafeCsvHeaderKey(rawHeader)) {
    return null;
  }
  return ALIAS_LOOKUP.get(normalizeCsvHeader(rawHeader)) ?? null;
}

export interface ValidatedStudentCsvHeaders {
  /** Maps column index -> canonical StudentCsvColumnKey */
  columnByIndex: Map<number, StudentCsvColumnKey>;
  /** Canonical column keys present in the CSV header row */
  presentColumns: Set<StudentCsvColumnKey>;
  /** Unrecognized headers preserved cleanly for diagnostic transparency */
  unknownHeaders: string[];
}

/**
 * Validates CSV headers for student import, rejecting prototype-pollution keys,
 * duplicate normalized headers, duplicate alias mappings to the same canonical field,
 * and missing required import columns.
 */
export function validateStudentCsvHeaders(
  headers: readonly string[],
  options: { requireMinimumColumns?: boolean } = {}
): ValidatedStudentCsvHeaders {
  if (headers.length === 0) {
    throw new CsvValidationError("CSV file has no header row.");
  }

  const seenRawNormalized = new Map<string, string>();
  const seenCanonical = new Map<StudentCsvColumnKey, string>();
  const columnByIndex = new Map<number, StudentCsvColumnKey>();
  const unknownHeaders: string[] = [];

  for (let idx = 0; idx < headers.length; idx += 1) {
    const rawHeader = headers[idx] ?? "";
    const trimmed = stripUtf8Bom(rawHeader).trim();

    if (!trimmed) {
      throw new CsvValidationError(
        `CSV column ${idx + 1} has an empty header name.`
      );
    }

    if (isUnsafeCsvHeaderKey(trimmed)) {
      throw new CsvValidationError(
        `Unsafe CSV column header "${trimmed}" is not permitted.`
      );
    }

    const normalized = normalizeCsvHeader(trimmed);
    const prevRaw = seenRawNormalized.get(normalized);
    if (prevRaw !== undefined) {
      throw new CsvValidationError(
        `Duplicate CSV column header "${trimmed}" (conflicts with "${prevRaw}").`
      );
    }
    seenRawNormalized.set(normalized, trimmed);

    const canonical = mapCsvHeaderToStudentColumn(trimmed);
    if (canonical) {
      const prevCanonicalHeader = seenCanonical.get(canonical);
      if (prevCanonicalHeader !== undefined) {
        const label = COLUMN_BY_KEY.get(canonical)?.exportHeader ?? canonical;
        throw new CsvValidationError(
          `Ambiguous CSV headers: "${prevCanonicalHeader}" and "${trimmed}" both map to "${label}".`
        );
      }
      seenCanonical.set(canonical, trimmed);
      columnByIndex.set(idx, canonical);
    } else {
      unknownHeaders.push(trimmed);
    }
  }

  if (options.requireMinimumColumns !== false) {
    const missingRequired = STUDENT_CSV_COLUMNS.filter(
      (col) => col.requiredOnImport && !seenCanonical.has(col.key)
    ).map((col) => col.exportHeader);

    if (missingRequired.length > 0) {
      throw new CsvValidationError(
        `Missing required CSV columns: ${missingRequired.join(", ")}.`
      );
    }
  }

  return {
    columnByIndex,
    presentColumns: new Set(seenCanonical.keys()),
    unknownHeaders,
  };
}

/**
 * Maps a parsed CSV key/value object to a prototype-null canonical StudentCsvColumnKey
 * map, rejecting unsafe prototype keys and duplicate/ambiguous aliases cleanly.
 */
export function mapCsvRecordToStudentFields(
  rawRecord: Readonly<Record<string, string>>
): Partial<Record<StudentCsvColumnKey, string>> {
  const mapped = Object.create(null) as Partial<
    Record<StudentCsvColumnKey, string>
  >;
  const seenCanonical = new Map<StudentCsvColumnKey, string>();

  for (const [header, value] of Object.entries(rawRecord)) {
    if (isUnsafeCsvHeaderKey(header)) {
      throw new CsvValidationError(
        `Unsafe CSV column header "${header.trim()}" is not permitted.`
      );
    }
    const key = mapCsvHeaderToStudentColumn(header);
    if (key) {
      const prev = seenCanonical.get(key);
      if (prev !== undefined) {
        const label = COLUMN_BY_KEY.get(key)?.exportHeader ?? key;
        throw new CsvValidationError(
          `Ambiguous CSV headers: "${prev}" and "${header}" both map to "${label}".`
        );
      }
      seenCanonical.set(key, header);
      Object.defineProperty(mapped, key, {
        value,
        enumerable: true,
        writable: true,
        configurable: true,
      });
    }
  }

  return mapped;
}

/**
 * Removes a leading apostrophe added by spreadsheet formula-injection protection
 * (`'+919876543210` -> `+919876543210`) explicitly during typed import normalization,
 * without altering ordinary apostrophes (`"D'Souza"`) or mutating `parseCsvText()` output.
 */
export function stripExcelFormulaGuard(value: string): string {
  return EXCEL_FORMULA_GUARD_PREFIX_REGEX.test(value) ? value.slice(1) : value;
}

/**
 * Normalizes an imported CSV phone cell explicitly without mutating raw CSV rows.
 */
export function normalizeImportedCsvPhoneValue(rawPhone: string): string {
  const unguarded = stripExcelFormulaGuard(rawPhone.trim());
  return unguarded.trim();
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

export interface ParsedCsvRecord {
  /** 1-based logical CSV record index preserved through blank-row filtering (quoted multiline fields count as 1 record) */
  recordNumber: number;
  cells: string[];
}

export interface ParsedCsvRecordsResult {
  headers: string[];
  headerRecordNumber: number;
  records: ParsedCsvRecord[];
  objects: Record<string, string>[];
}

/**
 * RFC 4180 CSV parser returning logical CSV records with their preserved 1-based
 * `recordNumber` before blank-row filtering. Quoted fields containing embedded
 * newlines remain a single logical CSV record.
 */
export function parseCsvRecords(csvText: string): ParsedCsvRecordsResult {
  const source = stripUtf8Bom(csvText);
  if (source.length === 0) {
    return { headers: [], headerRecordNumber: 0, records: [], objects: [] };
  }

  const parsedRecords: ParsedCsvRecord[] = [];
  let currentRow: string[] = [];
  let currentField = "";
  let inQuotes = false;

  const pushRecord = (cells: string[]) => {
    parsedRecords.push({
      recordNumber: parsedRecords.length + 1,
      cells,
    });
  };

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
      pushRecord(currentRow);
      currentRow = [];
      currentField = "";
      continue;
    }

    currentField += ch;
  }

  if (inQuotes) {
    throw new CsvValidationError("Unclosed quoted field in CSV input.");
  }

  // Flush final cell/row unless the input ended cleanly after a line break
  if (currentField.length > 0 || currentRow.length > 0) {
    currentRow.push(currentField);
    pushRecord(currentRow);
  }

  const nonEmptyRecords = parsedRecords.filter(
    (record) => !(record.cells.length === 1 && record.cells[0] === "")
  );

  if (nonEmptyRecords.length === 0) {
    return { headers: [], headerRecordNumber: 0, records: [], objects: [] };
  }

  const headerRecord = nonEmptyRecords[0];
  const headers = headerRecord.cells;
  const records: ParsedCsvRecord[] = nonEmptyRecords.slice(1).map((record) => {
    if (record.cells.length > headers.length) {
      throw new CsvValidationError(
        `CSV record ${record.recordNumber} has ${record.cells.length} columns, which exceeds the ${headers.length} columns defined in the header record.`
      );
    }
    return {
      recordNumber: record.recordNumber,
      cells: headers.map((_, colIdx) => record.cells[colIdx] ?? ""),
    };
  });

  const objects = records.map((record) => {
    const obj = Object.create(null) as Record<string, string>;
    headers.forEach((header, idx) => {
      if (header && !isUnsafeCsvHeaderKey(header)) {
        Object.defineProperty(obj, header, {
          value: record.cells[idx] ?? "",
          enumerable: true,
          writable: true,
          configurable: true,
        });
      }
    });
    return obj;
  });

  return {
    headers,
    headerRecordNumber: headerRecord.recordNumber,
    records,
    objects,
  };
}

/**
 * RFC 4180 CSV parser preserving UTF-8 / Tamil Unicode, commas, escaped quotes,
 * embedded newlines, and empty fields without silently modifying values.
 */
export function parseCsvText(csvText: string): ParsedCsvResult {
  const parsed = parseCsvRecords(csvText);
  return {
    headers: parsed.headers,
    rows: parsed.records.map((r) => r.cells),
    objects: parsed.objects,
  };
}

export interface ParsedStudentImportCsvRow {
  /** 1-based logical CSV record number preserved through blank-row filtering (quoted multiline cells count as 1 logical record) */
  rowNumber: number;
  fields: Partial<Record<StudentCsvColumnKey, string>>;
}

export interface ParsedStudentImportCsvResult {
  headers: ValidatedStudentCsvHeaders;
  rows: ParsedStudentImportCsvRow[];
}

/**
 * Parses CSV text strictly by column index after validating all headers for
 * ambiguity, duplicates, required columns, and prototype safety.
 * Cell values are kept raw (`parseCsvText` is never mutated silently).
 * `rowNumber` reflects the 1-based logical CSV record number preserved across
 * blank-row filtering (not physical file line number).
 */
export function parseStudentImportCsv(
  csvText: string
): ParsedStudentImportCsvResult {
  const parsed = parseCsvRecords(csvText);
  if (parsed.headers.length === 0) {
    throw new CsvValidationError("CSV file is empty.");
  }

  const validatedHeaders = validateStudentCsvHeaders(parsed.headers, {
    requireMinimumColumns: true,
  });

  const rows: ParsedStudentImportCsvRow[] = parsed.records.map((record) => {
    const fields = Object.create(null) as Partial<
      Record<StudentCsvColumnKey, string>
    >;
    validatedHeaders.columnByIndex.forEach((columnKey, colIdx) => {
      Object.defineProperty(fields, columnKey, {
        value: record.cells[colIdx] ?? "",
        enumerable: true,
        writable: true,
        configurable: true,
      });
    });

    return {
      rowNumber: record.recordNumber,
      fields,
    };
  });

  return {
    headers: validatedHeaders,
    rows,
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
