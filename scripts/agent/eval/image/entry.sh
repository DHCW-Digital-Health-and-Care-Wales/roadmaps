#!/bin/sh
# The container's own process: the one way out, a bridge from the CLI's proxy address to a socket. The box goes when it
# does, so one whose runner was killed doesn't stay.
rm -f /.dockerenv
exec timeout 40m socat TCP-LISTEN:3128,bind=127.0.0.1,fork,reuseaddr UNIX-CONNECT:/run/dev/net.sock
