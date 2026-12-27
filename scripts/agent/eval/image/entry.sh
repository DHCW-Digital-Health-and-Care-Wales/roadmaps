#!/bin/sh
# This machine's own process: the one way out, a bridge from the proxy's address to a socket. The machine goes when it does.
rm -f /.dockerenv
exec timeout "${BOX_MINUTES:?}m" socat TCP-LISTEN:3128,bind=127.0.0.1,fork,reuseaddr UNIX-CONNECT:/run/dev/net.sock
