import { describe, expect, it } from "vitest";
import {
  UTF8_BOM,
  buildSafeCsvFilename,
  escapeCsvField,
  isDangerousCsvFormula,
  mapCsvHeaderToStudentColumn,
  mapCsvRecordToStudentFields,
  neutralizeCsvFormula,
  normalizeCsvHeader,
  parseCsvText,
  prependUtf8Bom,
  serializeCsv,
  stripUtf8Bom,
  STUDENT_CSV_EXPORT_HEADERS,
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
    // Must not silently mutate cell values
    expect(mapped).toEqual({
      fullName: "  அர்ஜுன் கார்த்திக் ",
      parentPhone: "+919876543210",
    });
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

  it("handles empty inputs and rejects unclosed quoted fields cleanly", () => {
    expect(parseCsvText("")).toEqual({ headers: [], rows: [], objects: [] });
    expect(parseCsvText(`${UTF8_BOM}\r\n`)).toEqual({
      headers: [],
      rows: [],
      objects: [],
    });
    expect(() => parseCsvText('Full Name,Notes\n"Unclosed,abc')).toThrow(
      "Unclosed quoted field in CSV input."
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
