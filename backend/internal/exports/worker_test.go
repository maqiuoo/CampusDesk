package exports

import (
	"bytes"
	"encoding/csv"
	"testing"

	"github.com/maqiuoo/CampusDesk/backend/internal/store"
)

func TestCSV(t *testing.T) {
	for _, tc := range []struct{ name, expected string }{
		{"備品,工具", "備品,工具"}, {"=SUM(A1)", "'=SUM(A1)"}, {"  +1", "'  +1"}, {"-2", "'-2"}, {"\t@x", "'\t@x"}, {"", ""},
	} {
		t.Run(tc.name, func(t *testing.T) {
			data, err := encodeCSV(2026, []store.SummaryRow{{ID: "id", Name: tc.name, Total: 1000, Planned: 300, Actual: 200}})
			if err != nil || !bytes.HasPrefix(data, []byte("\xef\xbb\xbf")) {
				t.Fatal(err)
			}
			records, err := csv.NewReader(bytes.NewReader(data[3:])).ReadAll()
			if err != nil || len(records) != 2 || records[1][2] != tc.expected || records[1][6] != "500" {
				t.Fatalf("csv: %v %v", records, err)
			}
		})
	}
	if _, err := encodeCSV(2026, make([]store.SummaryRow, 5001)); err == nil {
		t.Fatal("expected size limit")
	}
}

func BenchmarkCSV(b *testing.B) {
	rows := make([]store.SummaryRow, 5000)
	for i := range rows {
		rows[i] = store.SummaryRow{ID: "0fdeb25b-9074-4a17-a376-d514c866dbb4", Name: "備品・消耗品費", Total: 1500000, Planned: 10000, Actual: 30000}
	}
	b.ReportAllocs()
	for b.Loop() {
		if _, err := encodeCSV(2026, rows); err != nil {
			b.Fatal(err)
		}
	}
}
