import { describe, expect, it } from "vitest";
import {
  CsvValidationError,
  UTF8_BOM,
  buildSafeCsvFilename,
  escapeCsvField,
  isDangerousCsvFormula,
  isUnsafeCsvHeaderKey,
  mapCsvHeaderToStudentColumn,
  mapCsvRecordToStudentFields,
  neutralizeCsvFormula,
  normalizeCsvHeader,
  normalizeImportedCsvPhoneValue,
  parseCsvRecords,
  parseCsvText,
  parseStudentImportCsv,
  prependUtf8Bom,
  serializeCsv,
  stripExcelFormulaGuard,
  stripUtf8Bom,
  STUDENT_CSV_EXPORT_HEADERS,
  validateStudentCsvHeaders,
} from "@/lib/utils/csv";

describe("CSV foundation utilities", () => {
  it("normalizes headers, strips BOM, and maps student CSV aliases cleanly", () => {
    expect(normalizeCsvHeader(`${UTF8_BOM}  Full_Name `)).toBe("full name");
    expect(normalizeCsvHeader("Parent/Guardian Name")).toBe(
      "parent guardian name"
    );

    expect(mapCsvHeaderToStudentColumn("Student ID")).toBe("studentCode");
    expect(mapCsvHeaderToStudentColumn("Student Name")).toBe("fullName");
    expect(mapCsvHeaderToStudentColumn("Parent Mobile")).toBe("parentPhone");
    expect(mapCsvHeaderToStudentColumn("Monthly Fee (INR)")).toBe(
      "monthlyFeeInr"
    );
    expect(mapCsvHeaderToStudentColumn("Unknown Column")).toBeNull();

    const raw = {
      "Full Name": "  அர்ஜுன் கார்த்திக் ",
      "Parent Phone": "+919876543210",
      Extra: "ignored",
    };
    const mapped = mapCsvRecordToStudentFields(raw);
    expect(Object.getPrototypeOf(mapped)).toBeNull();
    // Must not silently mutate cell values
    expect({ ...mapped }).toEqual({
      fullName: "  அர்ஜுன் கார்த்திக் ",
      parentPhone: "+919876543210",
    });
  });

  it("rejects prototype-polluting headers cleanly across parser, validator, and record mapper", () => {
    expect(isUnsafeCsvHeaderKey("__proto__")).toBe(true);
    expect(isUnsafeCsvHeaderKey(" constructor ")).toBe(true);
    expect(isUnsafeCsvHeaderKey(`${UTF8_BOM}prototype`)).toBe(true);
    expect(isUnsafeCsvHeaderKey("Full Name")).toBe(false);

    const parsed = parseCsvText(
      "Full Name,Parent Name,Parent Phone,__proto__,constructor\nArjun,Karthik,+919876543210,bad,bad2"
    );
    expect(Object.getPrototypeOf(parsed.objects[0])).toBeNull();
    expect("constructor" in parsed.objects[0]).toBe(false);
    expect(({} as { polluted?: unknown }).polluted).toBeUndefined();

    expect(() =>
      validateStudentCsvHeaders([
        "Full Name",
        "Parent Name",
        "Parent Phone",
        "__proto__",
      ])
    ).toThrow(CsvValidationError);

    expect(() =>
      parseStudentImportCsv(
        "Full Name,Parent Name,Parent Phone,constructor\nArjun,Karthik,+919876543210,x"
      )
    ).toThrow('Unsafe CSV column header "constructor" is not permitted.');

    const dangerousObj = JSON.parse(
      '{"Full Name":"Arjun","__proto__":"evil"}'
    ) as Record<string, string>;
    expect(() => mapCsvRecordToStudentFields(dangerousObj)).toThrow(
      CsvValidationError
    );
  });

  it("rejects duplicate headers, duplicate alias mappings, and missing required import columns", () => {
    expect(() =>
      parseStudentImportCsv(
        "Full Name,full_name,Parent Name,Parent Phone\nArjun,Arjun2,Karthik,9876543210"
      )
    ).toThrow(CsvValidationError);

    expect(() =>
      parseStudentImportCsv(
        "Full Name,Parent Name,Parent Phone,Parent Mobile\nArjun,Karthik,9876543210,9876543211"
      )
    ).toThrow(
      'Ambiguous CSV headers: "Parent Phone" and "Parent Mobile" both map to "Parent Phone".'
    );

    expect(() =>
      validateStudentCsvHeaders(["Full Name", "Parent Name"])
    ).toThrow("Missing required CSV columns: Parent Phone.");

    expect(() =>
      parseStudentImportCsv("Full Name,,Parent Phone\nArjun,x,9876543210")
    ).toThrow("CSV column 2 has an empty header name.");
  });

  it("strips spreadsheet formula guards on phone re-import without mutating parseCsvText output", () => {
    expect(stripExcelFormulaGuard("'+919876543210")).toBe("+919876543210");
    expect(stripExcelFormulaGuard("'=SUM(A1)")).toBe("=SUM(A1)");
    expect(stripExcelFormulaGuard("D'Souza")).toBe("D'Souza");
    expect(normalizeImportedCsvPhoneValue(" '+91 98765-43210 ")).toBe(
      "+91 98765-43210"
    );

    const exportedCsv = serializeCsv(
      ["Full Name", "Parent Name", "Parent Phone", "Notes"],
      [["அர்ஜுன்", "கார்த்திக்", "+919876543210", "Parent O'Connor"]],
      { includeBom: true, neutralizeFormulas: true }
    );

    // Raw CSV parsing preserves formula guard verbatim
    const rawParsed = parseCsvText(exportedCsv);
    expect(rawParsed.rows[0]?.[2]).toBe("'+919876543210");

    // Structured student CSV import keeps raw fields intact for downstream phone normalization
    const importParsed = parseStudentImportCsv(exportedCsv);
    expect(importParsed.rows).toHaveLength(1);
    expect(importParsed.rows[0]?.rowNumber).toBe(2);
    expect(importParsed.rows[0]?.fields.fullName).toBe("அர்ஜுன்");
    expect(importParsed.rows[0]?.fields.parentPhone).toBe("'+919876543210");
    expect(
      normalizeImportedCsvPhoneValue(
        importParsed.rows[0]?.fields.parentPhone ?? ""
      )
    ).toBe("+919876543210");
    expect(importParsed.rows[0]?.fields.notes).toBe("Parent O'Connor");
  });

  it("neutralizes spreadsheet formula injection safely without altering already-escaped values", () => {
    for (const payload of [
      "=1+1",
      "=CMD|' /C calc'!A0",
      "+1+1",
      "+919876543210",
      "-100",
      "@SUM(1+1)",
      "\t=1+1",
      "\r=1+1",
      "  =2+2",
    ]) {
      expect(isDangerousCsvFormula(payload)).toBe(true);
      const neutralized = neutralizeCsvFormula(payload);
      expect(neutralized).toBe(`'${payload}`);
      expect(neutralizeCsvFormula(neutralized)).toBe(neutralized);
    }

    expect(isDangerousCsvFormula("Arjun Karthik")).toBe(false);
    expect(isDangerousCsvFormula("அர்ஜுன்")).toBe(false);
    expect(escapeCsvField("=SUM(A1:A2)")).toBe("'=SUM(A1:A2)");
    expect(escapeCsvField("+919876543210")).toBe("'+919876543210");
    expect(escapeCsvField(null)).toBe("");
    expect(escapeCsvField(undefined)).toBe("");
  });

  it("escapes commas, quotes, embedded newlines, and Tamil Unicode cleanly during round-trip", () => {
    const csv = serializeCsv(
      STUDENT_CSV_EXPORT_HEADERS.slice(0, 5),
      [
        [
          "STU-0001",
          "அர்ஜுன், கார்த்திக்",
          'Smt. "Meena" Devi',
          "+919876543210",
          "Line 1\nLine 2 — தமிழ்",
        ],
        ["STU-0002", "Kaviya", "Raja", "", ""],
      ],
      { includeBom: true }
    );

    expect(csv.startsWith(UTF8_BOM)).toBe(true);
    expect(prependUtf8Bom(csv)).toBe(csv);
    expect(stripUtf8Bom(csv).startsWith("Student ID,")).toBe(true);

    const parsed = parseCsvText(csv);
    expect(parsed.headers).toEqual([
      "Student ID",
      "Full Name",
      "Parent Name",
      "Parent Phone",
      "Parent Email",
    ]);
    expect(parsed.rows).toHaveLength(2);
    expect(parsed.rows[0]).toEqual([
      "STU-0001",
      "அர்ஜுன், கார்த்திக்",
      'Smt. "Meena" Devi',
      "'+919876543210",
      "Line 1\nLine 2 — தமிழ்",
    ]);
    expect(parsed.objects[1]).toEqual({
      "Student ID": "STU-0002",
      "Full Name": "Kaviya",
      "Parent Name": "Raja",
      "Parent Phone": "",
      "Parent Email": "",
    });
  });

  it("handles empty inputs, rejects unclosed quotes, and enforces column count on ragged CSV rows", () => {
    expect(parseCsvText("")).toEqual({ headers: [], rows: [], objects: [] });
    expect(parseCsvText(`${UTF8_BOM}\r\n`)).toEqual({
      headers: [],
      rows: [],
      objects: [],
    });
    expect(() => parseCsvText('Full Name,Notes\n"Unclosed,abc')).toThrow(
      "Unclosed quoted field in CSV input."
    );

    // 1. Extra trailing cell must throw instead of silently shifting/dropping data
    expect(() =>
      parseCsvText(
        "Full Name,Parent Name,Parent Phone\nArjun,Karthik,9876543210,EXTRA"
      )
    ).toThrow(
      "CSV record 2 has 4 columns, which exceeds the 3 columns defined in the header record."
    );

    // 2. Quoted field containing a comma succeeds cleanly
    const quotedComma = parseStudentImportCsv(
      'Full Name,Parent Name,Parent Phone\n"Arjun, Jr.",Karthik,+919876543210'
    );
    expect(quotedComma.rows).toHaveLength(1);
    expect(quotedComma.rows[0]?.fields.fullName).toBe("Arjun, Jr.");

    // 3. Quoted multiline field preserves newline without splitting columns
    const quotedMultiline = parseStudentImportCsv(
      'Full Name,Parent Name,Parent Phone,Notes\nArjun,Karthik,+919876543210,"Line 1\nLine 2"'
    );
    expect(quotedMultiline.rows).toHaveLength(1);
    expect(quotedMultiline.rows[0]?.fields.notes).toBe("Line 1\nLine 2");

    // 4. Normal empty trailing field when header declares column succeeds cleanly
    const emptyTrailing = parseStudentImportCsv(
      "Full Name,Parent Name,Parent Phone,Notes\nArjun,Karthik,+919876543210,"
    );
    expect(emptyTrailing.rows).toHaveLength(1);
    expect(emptyTrailing.rows[0]?.fields.notes).toBe("");

    // 5. Malformed row following valid rows fails with exact logical record number
    expect(() =>
      parseStudentImportCsv(
        [
          "Full Name,Parent Name,Parent Phone",
          "Arjun,Karthik,9876543210",
          "Divya,Meena,9876543211",
          "Kaviya,Raja,9876543212,EXTRA_COL",
        ].join("\n")
      )
    ).toThrow(
      "CSV record 4 has 4 columns, which exceeds the 3 columns defined in the header record."
    );
  });

  it("preserves 1-based logical CSV record numbers across blank-row filtering and quoted multiline fields", () => {
    // Blank records before header + blank records before/between valid & invalid records
    const withBlankRows = [
      "",
      "Full Name,Parent Name,Parent Phone,Notes",
      "",
      'Arjun,Karthik,+919876543210,"Multiline note\nsecond line\nthird line"',
      "",
      "",
      "Divya,Meena,9876543211,OK",
    ].join("\n");

    const parsedWithBlanks = parseCsvRecords(withBlankRows);
    expect(parsedWithBlanks.headerRecordNumber).toBe(2);
    expect(parsedWithBlanks.records.map((r) => r.recordNumber)).toEqual([4, 7]);

    const imported = parseStudentImportCsv(withBlankRows);
    expect(imported.rows.map((r) => r.rowNumber)).toEqual([4, 7]);
    expect(imported.rows[0]?.fields.notes).toBe(
      "Multiline note\nsecond line\nthird line"
    );

    // Blank row right before an invalid/ragged record preserves logical record number
    expect(() =>
      parseStudentImportCsv(
        [
          "Full Name,Parent Name,Parent Phone",
          "",
          "Arjun,Karthik,9876543210",
          "",
          "Divya,Meena,9876543211,UNEXPECTED",
        ].join("\n")
      )
    ).toThrow(
      "CSV record 5 has 4 columns, which exceeds the 3 columns defined in the header record."
    );
  });

  it("generates filesystem-safe Asia/Kolkata CSV filenames", () => {
    const fixedDate = new Date("2026-12-30T19:00:00.000Z"); // 2026-12-31 00:30 IST
    expect(buildSafeCsvFilename("FeeTrack Students Export", fixedDate)).toBe(
      "feetrack-students-export-2026-12-31.csv"
    );
    expect(buildSafeCsvFilename("../../etc/passwd\\students", fixedDate)).toBe(
      "etc-passwd-students-2026-12-31.csv"
    );
    expect(buildSafeCsvFilename("///...", fixedDate)).toBe(
      "feetrack-export-2026-12-31.csv"
    );
  });
});
