"""
DISP — Reference Display Adapter
=================================
Implements the DISP fingerprint display primitive.

Protocol (stdin, line-by-line):
    P <x> <y> <color>   — plot pixel at (x, y) with 0xRRGGBB color
    F                   — flush (render accumulated pixels to screen)
    C                   — clear screen
    Q                   — quit

Example:
    echo -e "P 10 20 16711680\nF" | python disp.py
    your-interpreter myprogram.b98 | python disp.py

The display adapter decouples the interpreter from the renderer.
Any interpreter that can write to stdout can drive this window.
"""

import pygame
import sys
import threading
import queue

WIDTH   = 300
HEIGHT  = 400
FPS     = 60
BG      = (0, 0, 0)


def stdin_reader(cmd_queue: queue.Queue):
    """Read commands from stdin on a background thread."""
    for raw in sys.stdin:
        line = raw.strip()
        if line:
            cmd_queue.put(line)
    cmd_queue.put("EOF")  # stdin closed, but keep window open


def parse_command(line: str):
    """
    Returns a tuple:
        ('P', x, y, color_int)
        ('F',)
        ('C',)
        ('Q',)
        None  — unrecognised, ignore
    """
    parts = line.split()
    if not parts:
        return None

    op = parts[0].upper()

    if op == 'P':
        if len(parts) < 4:
            return None
        try:
            x = int(parts[1])
            y = int(parts[2])
            # Accept decimal or 0xRRGGBB hex
            c = int(parts[3], 0)
            return ('P', x, y, c)
        except ValueError:
            return None

    if op in ('F', 'C', 'Q'):
        return (op,)

    return None


def hex_to_rgb(color: int):
    return ((color >> 16) & 0xFF, (color >> 8) & 0xFF, color & 0xFF)


def main():
    pygame.init()
    screen = pygame.display.set_mode((WIDTH, HEIGHT))
    pygame.display.set_caption("DISP")
    clock  = pygame.time.Clock()

    # Back-buffer: accumulate pixels between flushes
    buffer = pygame.Surface((WIDTH, HEIGHT))
    buffer.fill(BG)

    cmd_queue: queue.Queue = queue.Queue()
    reader = threading.Thread(target=stdin_reader, args=(cmd_queue,), daemon=True)
    reader.start()

    running = True
    dirty   = False  # only blit buffer→screen when something changed

    while running:
        # ── pygame events ─────────────────────────────────────
        for event in pygame.event.get():
            if event.type == pygame.QUIT:
                running = False
            elif event.type == pygame.KEYDOWN and event.key == pygame.K_ESCAPE:
                running = False

        # ── drain the command queue ────────────────────────────
        try:
            while True:
                cmd = cmd_queue.get_nowait()
                parsed = parse_command(cmd)
                if parsed is None:
                    continue

                op = parsed[0]

                if op == 'P':
                    _, x, y, color = parsed
                    if 0 <= x < WIDTH and 0 <= y < HEIGHT:
                        buffer.set_at((x, y), hex_to_rgb(color))
                    dirty = True

                elif op == 'F':
                    screen.blit(buffer, (0, 0))
                    pygame.display.flip()
                    dirty = False

                elif op == 'C':
                    buffer.fill(BG)
                    screen.fill(BG)
                    pygame.display.flip()
                    dirty = False

                elif op == 'Q':
                    running = False

                elif op == 'EOF':
                    pass  # stdin closed — keep window open until user closes it

        except queue.Empty:
            pass

        clock.tick(FPS)

    pygame.quit()
    sys.exit(0)


if __name__ == "__main__":
    main()
