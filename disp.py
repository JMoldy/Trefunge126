"""
DISP — Reference Display Adapter
=================================
Protocol (stdin, line-by-line):

    P x y color     — plot pixel at (x, y), color as decimal or 0xRRGGBB
    F               — flush back-buffer to screen
    B 0|1           — buffering off (0) or on (1). Default: on
    R w h           — resize window to w x h
    C               — clear screen
    Q               — quit

Usage:
    python disp.py                        # 400x300, buffered
    python disp.py 800 600                # custom resolution
    python disp.py 800 600 --immediate    # custom res, no buffering

Pipe:
    your-interpreter program.b98 | python disp.py
"""

import pygame
import sys
import threading
import queue
import argparse


BG  = (0, 0, 0)
FPS = 60


def stdin_reader(cmd_queue: queue.Queue):
    for raw in sys.stdin:
        line = raw.strip()
        if line:
            cmd_queue.put(line)
    cmd_queue.put("EOF")


def parse_command(line: str):
    parts = line.split()
    if not parts:
        return None
    op = parts[0].upper()

    if op == 'P':
        if len(parts) < 4:
            return None
        try:
            return ('P', int(parts[1]), int(parts[2]), int(parts[3], 0))
        except ValueError:
            return None

    if op == 'B':
        if len(parts) < 2:
            return None
        return ('B', parts[1] == '1')

    if op == 'R':
        if len(parts) < 3:
            return None
        try:
            return ('R', int(parts[1]), int(parts[2]))
        except ValueError:
            return None

    if op in ('F', 'C', 'Q', 'EOF'):
        return (op,)

    return None


def hex_to_rgb(color: int):
    return ((color >> 16) & 0xFF, (color >> 8) & 0xFF, color & 0xFF)


def main():
    parser = argparse.ArgumentParser(description="DISP reference display adapter")
    parser.add_argument('width',   nargs='?', type=int, default=400)
    parser.add_argument('height',  nargs='?', type=int, default=300)
    parser.add_argument('--immediate', action='store_true',
                        help="Disable buffering — draw pixels directly to screen")
    args = parser.parse_args()

    width     = args.width
    height    = args.height
    buffered  = not args.immediate

    pygame.init()
    screen = pygame.display.set_mode((width, height), pygame.RESIZABLE)
    pygame.display.set_caption("DISP")
    clock  = pygame.time.Clock()

    buffer = pygame.Surface((width, height))
    buffer.fill(BG)

    cmd_queue: queue.Queue = queue.Queue()
    reader = threading.Thread(target=stdin_reader, args=(cmd_queue,), daemon=True)
    reader.start()

    running = True

    while running:
        for event in pygame.event.get():
            if event.type == pygame.QUIT:
                running = False
            elif event.type == pygame.KEYDOWN and event.key == pygame.K_ESCAPE:
                running = False

        try:
            while True:
                cmd = cmd_queue.get_nowait()
                parsed = parse_command(cmd)
                if parsed is None:
                    continue

                op = parsed[0]

                if op == 'P':
                    _, x, y, color = parsed
                    if 0 <= x < width and 0 <= y < height:
                        rgb = hex_to_rgb(color)
                        buffer.set_at((x, y), rgb)
                        if not buffered:
                            screen.set_at((x, y), rgb)
                            pygame.display.flip()

                elif op == 'F':
                    screen.blit(buffer, (0, 0))
                    pygame.display.flip()

                elif op == 'B':
                    buffered = parsed[1]

                elif op == 'R':
                    _, w, h = parsed
                    width, height = w, h
                    screen = pygame.display.set_mode((width, height), pygame.RESIZABLE)
                    buffer = pygame.Surface((width, height))
                    buffer.fill(BG)

                elif op == 'C':
                    buffer.fill(BG)
                    screen.fill(BG)
                    pygame.display.flip()

                elif op == 'Q':
                    running = False

                elif op == 'EOF':
                    pass  # stdin closed — window stays open

        except queue.Empty:
            pass

        clock.tick(FPS)

    pygame.quit()
    sys.exit(0)


if __name__ == "__main__":
    main()
