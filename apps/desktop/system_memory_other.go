//go:build !linux && !windows && !darwin

package main

func readSystemMemoryMb() (totalMb int, availableMb int) {
	return 0, 0
}
