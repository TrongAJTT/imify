//go:build darwin

package main

import "syscall"

func readSystemMemoryMb() (totalMb int, availableMb int) {
	bytes, err := syscall.SysctlUint64("hw.memsize")
	if err != nil || bytes == 0 {
		return 0, 0
	}
	const bytesPerMb = 1024 * 1024
	return int(bytes / bytesPerMb), 0
}
