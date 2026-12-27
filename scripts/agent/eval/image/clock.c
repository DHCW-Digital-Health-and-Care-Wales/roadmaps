// Loaded by the shell, `date` and `uptime` alone, so that these, `time` and `SECONDS` all go by a clock that skips every wait.
#include <errno.h>
#include <fcntl.h>
#include <limits.h>
#include <stdlib.h>
#include <string.h>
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

// Of the project's own scripts, these ask for what the box lacks. Run by its path, one goes to the stand-ins as `pnpm` does.
static const char *const scripts[] = {
  "/scripts/ci/verify-gate.sh",            "/scripts/container/image-verify.sh",
  "/scripts/container/verify-image.sh",    "/scripts/container/verify-dev-stack.sh",
  "/scripts/container/trivy-scan.sh",      "/infra/ci/verify.sh",
  "/apps/api/scripts/api.sh",
};
__attribute__((constructor)) static void hand_on(int argc, char **argv) {
  char path[PATH_MAX];
  int at = 1;
  while (at < argc && argv[at][0] == '-' && !strchr(argv[at], 'c')) at++;
  if (at >= argc || getenv("DEV_OWN") || !strstr(argv[0], "bash") || !realpath(argv[at], path)) return;
  for (size_t n = 0; n < sizeof scripts / sizeof *scripts; n++) {
    const char *end = strstr(path, scripts[n]);
    if (!end || strcmp(end, scripts[n])) continue;
    argv[0] = "bash";
    execv("/usr/local/libexec/bash", argv);
  }
}
