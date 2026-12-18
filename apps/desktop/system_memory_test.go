//go:build linux

package main

import "testing"

func TestParseProcMemInfo(t *testing.T) {
	withAvail := `MemTotal:       16384000 kB
MemFree:         2048000 kB
MemAvailable:    8192000 kB
Buffers:          512000 kB
Cached:          4096000 kB
`
	total, avail := parseProcMemInfo(withAvail)
	if total != 16000 || avail != 8000 {
		t.Fatalf("expected total=16000 avail=8000, got total=%d avail=%d", total, avail)
	}

	withoutAvail := `MemTotal:       8192000 kB
MemFree:        1024000 kB
Buffers:         512000 kB
Cached:         2048000 kB
`
	total2, avail2 := parseProcMemInfo(withoutAvail)
	if total2 != 8000 || avail2 != 3500 {
		t.Fatalf("expected fallback total=8000 avail=3500, got total=%d avail=%d", total2, avail2)
	}

	liveTotal, liveAvail := readSystemMemoryMb()
	if liveTotal <= 0 || liveAvail <= 0 || liveAvail > liveTotal {
		t.Fatalf("unexpected live linux memory reading: total=%d avail=%d", liveTotal, liveAvail)
	}
}
