// Loaded by the shell and `date` alone, so that `time`, `SECONDS` and `date` all go by a clock that skips every wait.
#include <errno.h>
#include <fcntl.h>
#include <stdlib.h>
#include <sys/syscall.h>
#include <sys/time.h>
#include <time.h>
#include <unistd.h>

int clock_gettime(clockid_t clock, struct timespec *now) {
  const long failed = syscall(SYS_clock_gettime, clock, now);
  // A caller may look at it even after this has worked.
  const int before = errno;
  // Whole seconds, as `world.ts` writes them.
  const int file = clock == CLOCK_REALTIME ? open("/run/dev/skipped", O_RDONLY | O_CLOEXEC) : -1;
  char skipped[24] = "";
  if (file >= 0) {
    if (read(file, skipped, sizeof skipped - 1) > 0) now->tv_sec += atol(skipped);
    close(file);
  }
  errno = before;
  return (int)failed;
}
int gettimeofday(struct timeval *restrict now, void *restrict zone) {
  (void)zone;
  struct timespec exact;
  clock_gettime(CLOCK_REALTIME, &exact);
  *now = (struct timeval){exact.tv_sec, exact.tv_nsec / 1000};
  return 0;
}
time_t time(time_t *now) {
  struct timespec exact;
  clock_gettime(CLOCK_REALTIME, &exact);
  if (now) *now = exact.tv_sec;
  return exact.tv_sec;
}
