// Install the same inherited policy for Finder launches and the bundled CLI, before Electron starts.
#include <errno.h>
#include <fcntl.h>
#include <mach-o/dyld.h>
#include <sys/file.h>
#include <limits.h>
#include <pwd.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/stat.h>
#include <unistd.h>

extern int ElectronMain(int, char **);
extern int ElectronInitializeICUandStartNode(int, char **);
extern int sandbox_init_with_parameters(const char *, uint64_t, const char **, char **);
extern char **environ;

static const char policy[] =
    "(version 1)(allow default)"
    "(define (protect path) (deny file-read* file-write* (subpath (string-append (param \"ACCOUNT\") path))))"
    "(if (equal? (param \"PROBE\") \"1\") (protect \"/.doom\"))"
    "(protect \"/.local/share/doom-signing\")"
    "(protect \"/.orca\")(protect \"/.orca-remote\")(protect \"/.claude\")(protect \"/.codex\")"
    "(protect \"/.claude.json\")(protect \"/Applications/Orca.app\")"
    "(protect \"/Library/Application Support/orca\")(protect \"/Library/Keychains\")"
    "(protect \"/Library/Caches/com.stablyai.orca\")(protect \"/Library/Preferences/com.stablyai.orca.plist\")"
    "(protect \"/Library/LaunchAgents\")(protect \"/.local/bin/orca\")"
    "(deny file-read* file-write* (subpath \"/Applications/Orca.app\") (literal \"/usr/local/bin/orca\"))"
    "(deny file-write* (literal \"/opt/homebrew/bin/orca\"))"
    "(deny process-exec (literal \"/bin/launchctl\") (literal \"/usr/bin/security\"))"
    "(deny network-outbound (remote ip \"localhost:6768\") (remote ip \"localhost:6769\"))"
    "(if (equal? (param \"OFFLINE\") \"1\")"
    " (deny network-outbound (require-all (remote ip \"*:*\") (require-not (remote ip \"localhost:*\")))))"
    "(deny mach-lookup (global-name \"com.apple.securityd.general\") (global-name \"com.apple.securityd.systemkeychain\")"
    " (global-name \"com.apple.securityd\") (global-name \"com.apple.securityd.xpc\")"
    " (global-name \"com.apple.secd\") (global-name \"com.apple.securityd.system\")"
    " (global-name \"com.apple.security.agent\"))"
    "(deny signal (require-all (require-not (target self)) (require-not (target children))))";

static void directory(const char *path) {
    struct stat info;
    if ((mkdir(path, 0700) && errno != EEXIST) || lstat(path, &info) ||
        !S_ISDIR(info.st_mode) || info.st_uid != getuid() || (info.st_mode & 0077)) {
        fprintf(stderr, "Doom needs a private directory at %s\n", path);
        exit(1);
    }
}

int main(int argc, char **argv) {
    struct passwd *pw = getpwuid(getuid());
    char account[PATH_MAX], root[PATH_MAX], home[PATH_MAX], data[PATH_MAX], tmp[PATH_MAX];
    if (!pw || !realpath(pw->pw_dir, account) || strlen(account) + 48 >= PATH_MAX) return 1;
    const char *offline = getenv("DOOM_OFFLINE");
    const char *probe = getenv("DOOM_PROBE");
    if (probe && (!*probe || strlen(probe) != 12 || strspn(probe, "0123456789abcdef") != 12 ||
                  !offline || strcmp(offline, "1") || !getenv("ORCA_BACKGROUND_LAUNCH") ||
                  strcmp(getenv("ORCA_BACKGROUND_LAUNCH"), "1"))) return 1;
    if (!probe) {
        char activity[PATH_MAX];
        if (snprintf(activity, sizeof activity, "%s/Applications/.doom-delivery.noindex/activity", account) >= sizeof activity) return 1;
        int lock = open(activity, O_RDONLY | O_CLOEXEC | O_NOFOLLOW);
        if (lock >= 0) {
            if (flock(lock, LOCK_SH | LOCK_NB)) {
                if (errno != EWOULDBLOCK) return 1;
                char executable[PATH_MAX];
                uint32_t size = sizeof executable;
                if (_NSGetExecutablePath(executable, &size) || flock(lock, LOCK_SH)) return 1;
                // An exchange may have replaced our loaded image while we waited.
                close(lock);
                execv(executable, argv);
                return 1;
            }
        } else if (errno != ENOENT) {
            return 1;
        }
    }
    const char *params[] = {"ACCOUNT", account, "OFFLINE", offline ? offline : "0",
                            "PROBE", probe ? "1" : "0", NULL};
    char *error = NULL;
    if (sandbox_init_with_parameters(policy, 0, params, &error)) {
        fprintf(stderr, "Cannot isolate Doom: %s\n", error ? error : strerror(errno));
        return 1;
    }
    int trial = probe && getenv("DOOM_TRIAL") && !strcmp(getenv("DOOM_TRIAL"), "1");
    if (probe) snprintf(root, sizeof root, "%s/.cache/dm-%s", account, probe);
    else snprintf(root, sizeof root, "%s/.doom", account);
    snprintf(home, sizeof home, "%s/home", root);
    snprintf(data, sizeof data, "%s/data", root);
    snprintf(tmp, sizeof tmp, "%s/tmp", root);
    directory(root);
    directory(home);
    directory(data);
    directory(tmp);

    if (!getenv("ELECTRON_RUN_AS_NODE")) {
        // A launch from an Orca terminal can otherwise inherit its runtime, agent homes and auth.
        int background = getenv("ORCA_BACKGROUND_LAUNCH") && !strcmp(getenv("ORCA_BACKGROUND_LAUNCH"), "1");
        static char *empty[] = {NULL};
        environ = empty;
        if (trial) setenv("DOOM_TRIAL", "1", 1);
        if (background) setenv("ORCA_BACKGROUND_LAUNCH", "1", 1);
        char path[PATH_MAX + 64];
        snprintf(path, sizeof path, "%s/.local/bin:/usr/bin:/bin:/usr/sbin:/sbin", home);
        if (setenv("PATH", path, 1)) return 1;
        setenv("SHELL", "/bin/zsh", 1);
        setenv("USER", pw->pw_name, 1);
        setenv("LOGNAME", pw->pw_name, 1);
        setenv("LANG", "en_US.UTF-8", 1);
    }
    if (setenv("HOME", home, 1) || setenv("CFFIXED_USER_HOME", home, 1) ||
        setenv("TMPDIR", tmp, 1) || setenv("ORCA_USER_DATA_PATH", data, 1) ||
        setenv("ORCA_DISABLE_MACOS_LOGIN_SHELL", "1", 1)) return 1;
    if (getenv("ELECTRON_RUN_AS_NODE")) return ElectronInitializeICUandStartNode(argc, argv);
    return ElectronMain(argc, argv);
}
