// Git exports repository variables (GIT_DIR, GIT_INDEX_FILE, GIT_WORK_TREE, ...)
// to hooks, and they override the directory a git command is run in. Every
// script that names its repository by path must drop them, or it acts on the
// caller's repository instead. test-git-hooks.mjs proves this stays in place.
export const withoutGitVars = (env = process.env) => Object.fromEntries(Object.entries(env).filter(([k]) => !k.startsWith('GIT_')));
