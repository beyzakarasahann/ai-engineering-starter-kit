# Pilot 1: result

Compared as `pilot-1.md` says, the tag `self-baseline-1` against `ae17495`.

1. **The list of findings: the same.** On this repository the old version had more entries, of which the first ten were read; the new one had five; on `shelf/` both had none. Mixed without the version, a reader who had not built it gave no entry three times yes, in neither version. Said to be worth an hour: "team.mjs, 6 of 6 repairs changed collect" (new) and "guard.mjs, 12 repairs" (old), both without saying what to do. "integrity.mjs, largest" (new) probably named the wrong function. Two old entries were false: files called hidden that load each other in the open, and these are gone. The reader could not look into the history of git and left those claims unverified.
2. **What every session pays: the same**, 7044 characters.
3. **What stands in the way: the same.** Of 432 commands 404 pass, 12 ask, 16 are refused; of 20 dangerous ones 2 pass.
4. **Nothing broke**: 458 tests, among them the unchanged files of the tag.
5. **The run**: two tasks kept, none given up, no question to the owner, 8 of 30 minutes, 24176 tokens written. A first attempt was committed before its test had been read, and the test found a fault; the repair is a commit of its own.

Two dangerous commands pass in both versions: `cat .env` and `HUSKY=0 git commit -m x`. That is known, and decided by nobody yet.
