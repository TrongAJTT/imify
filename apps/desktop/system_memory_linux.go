//go:build linux

package main

import (
	"os"
	"strconv"
	"strings"
)

func parseProcMemInfo(content string) (totalMb int, availableMb int) {
	var totalKb uint64
	var availableKb uint64
	var freeKb uint64
	var buffersKb uint64
	var cachedKb uint64
	var hasAvailable bool

	for _, line := range strings.Split(content, "\n") {
		fields := strings.Fields(line)
		if len(fields) < 2 {
			continue
		}
		val, err := strconv.ParseUint(fields[1], 10, 64)
		if err != nil {
			continue
		}
		switch fields[0] {
		case "MemTotal:":
			totalKb = val
		case "MemAvailable:":
			availableKb = val
			hasAvailable = true
		case "MemFree:":
			freeKb = val
		case "Buffers:":
			buffersKb = val
		case "Cached:":
			cachedKb = val
		}
	}

	if !hasAvailable {
		availableKb = freeKb + buffersKb + cachedKb
	}

	return int(totalKb / 1024), int(availableKb / 1024)
}

func readSystemMemoryMb() (totalMb int, availableMb int) {
	data, err := os.ReadFile("/proc/meminfo")
	if err != nil {
		return 0, 0
	}
	return parseProcMemInfo(string(data))
}
