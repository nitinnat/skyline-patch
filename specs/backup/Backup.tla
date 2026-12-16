------------------------------- MODULE Backup -------------------------------
(* The nightly archives and their verification: bin/backup writes an        *)
(* archive and, with --keep, deletes the oldest; bin/verify-backup restores *)
(* one into a throwaway database and records a pass beside it as            *)
(* <archive>.verified, which bin/schedule-backup --status looks for on the  *)
(* newest archive. The scripts lock the stack, so one runs at a time, and a *)
(* verification is split into the steps its EXIT trap can end it after.     *)
EXTENDS Integers, Sequences

CONSTANTS
    MaxArchives,     \* how many archives the model writes
    MaxLeaks,        \* how many drops the model lets fail
    Keep,            \* bin/backup --keep
    ClearOnFailure   \* TRUE: a failed run removes the record. FALSE: the code before, kept to show what it let through.

VARIABLES
    archives,    \* oldest first: whether each restores, and whether it has a .verified record
    written,     \* how many archives have been written
    dbs,         \* throwaway databases left on the stack
    dropFails,   \* Postgres refuses to drop a database, say because it is going down
    tx,          \* the verification under way, as in specs/purchases: [v |-> its state]
    passed,      \* whether each archive's last finished verification passed: history
    leaked,      \* how many drops have failed: history
    act

vars == <<archives, written, dbs, dropFails, tx, passed, leaked, act>>

Idle == [pc |-> "idle", archive |-> 0, db |-> FALSE, ok |-> FALSE]
Newest == Len(archives)
At(a, field) == archives[a][field]

Init ==
    /\ archives = <<>>
    /\ written = 0
    /\ dbs = 0
    /\ dropFails = FALSE
    /\ tx = [v |-> Idle]
    /\ passed = <<>>
    /\ leaked = 0
    /\ act = [type |-> "init"]

Free == tx.v.pc = "idle"

(* An archive that restores, or one that does not: a dump pg_restore refuses,*)
(* or counts that differ from its manifest.                                  *)
Backup(good) ==
    /\ Free /\ written < MaxArchives
    /\ archives' = Append(archives, [restores |-> good, verified |-> FALSE])
    /\ passed' = Append(passed, FALSE)
    /\ written' = written + 1
    /\ act' = [type |-> "backup", good |-> good]
    /\ UNCHANGED <<dbs, dropFails, tx, leaked>>

Drop(s, n) == [i \in 1..Len(s) - n |-> s[i + n]]

Prune ==
    /\ Free /\ Len(archives) > Keep
    /\ archives' = Drop(archives, Len(archives) - Keep)
    /\ passed' = Drop(passed, Len(passed) - Keep)
    /\ act' = [type |-> "prune"]
    /\ UNCHANGED <<written, dbs, dropFails, tx, leaked>>

(* Whether Postgres will drop a database by the time the run's trap asks.   *)
Postgres(fails) ==
    /\ Free
    /\ dropFails # fails
    /\ dropFails' = fails
    /\ act' = [type |-> "postgres", dropFails |-> fails]
    /\ UNCHANGED <<archives, written, dbs, tx, passed, leaked>>

(* The run takes away the archive's record before anything else.            *)
Start(a) ==
    /\ Free /\ a \in 1..Len(archives)
    /\ dropFails => leaked < MaxLeaks
    /\ archives' = [archives EXCEPT ![a].verified = FALSE]
    /\ tx' = [v |-> [Idle EXCEPT !.pc = "create", !.archive = a]]
    /\ act' = [type |-> "verify", archive |-> a, tx |-> "v"]
    /\ UNCHANGED <<written, dbs, dropFails, passed, leaked>>

Create ==
    /\ tx.v.pc = "create"
    /\ dbs' = dbs + 1
    /\ tx' = [tx EXCEPT !.v.pc = "restore", !.v.db = TRUE]
    /\ act' = [type |-> "create", tx |-> "v"]
    /\ UNCHANGED <<archives, written, dropFails, passed, leaked>>

(* pg_restore, then the revision and counts against the manifest.           *)
Restore ==
    /\ tx.v.pc = "restore"
    /\ tx' = [tx EXCEPT !.v.pc = IF At(tx.v.archive, "restores") THEN "record" ELSE "exit"]
    /\ act' = [type |-> "restore", tx |-> "v"]
    /\ UNCHANGED <<archives, written, dbs, dropFails, passed, leaked>>

(* The record is written to a .partial file and moved into place.            *)
Record ==
    /\ tx.v.pc = "record"
    /\ archives' = [archives EXCEPT ![tx.v.archive].verified = TRUE]
    /\ tx' = [tx EXCEPT !.v.pc = "exit", !.v.ok = TRUE]
    /\ act' = [type |-> "record", tx |-> "v"]
    /\ UNCHANGED <<written, dbs, dropFails, passed, leaked>>

(* The EXIT trap drops the throwaway database. A drop that fails fails the  *)
(* run, and a failed run leaves no record.                                  *)
Exit ==
    /\ tx.v.pc = "exit"
    /\ LET dropped == tx.v.db /\ ~dropFails
           ok == tx.v.ok /\ (dropped \/ ~tx.v.db)
           a == tx.v.archive
       IN /\ dbs' = IF dropped THEN dbs - 1 ELSE dbs
          /\ archives' = IF ok \/ ~ClearOnFailure THEN archives ELSE [archives EXCEPT ![a].verified = FALSE]
          /\ passed' = [passed EXCEPT ![a] = ok]
          /\ leaked' = IF tx.v.db /\ ~dropped THEN leaked + 1 ELSE leaked
    /\ tx' = [v |-> Idle]
    /\ act' = [type |-> "exit", tx |-> "v"]
    /\ UNCHANGED <<written, dropFails>>

Next ==
    \/ \E good \in BOOLEAN : Backup(good) \/ Postgres(good)
    \/ Prune
    \/ \E a \in 1..MaxArchives : Start(a)
    \/ Create \/ Restore \/ Record \/ Exit

Spec == Init /\ [][Next]_vars

-----------------------------------------------------------------------------
TypeOK ==
    /\ Len(archives) <= MaxArchives /\ Len(passed) = Len(archives)
    /\ dbs \in Nat
    /\ tx.v.pc \in {"idle", "create", "restore", "record", "exit"}

(* --status passes only when the newest archive restored, and the last run  *)
(* on it said so.                                                           *)
StatusMeansRestored ==
    Free /\ Newest > 0 /\ At(Newest, "verified") => At(Newest, "restores") /\ passed[Newest]
(* A finished run that failed leaves no record.                             *)
NoRecordAfterFailure == Free => \A a \in 1..Len(archives) : At(a, "verified") => passed[a]
(* A throwaway database is left only where its drop failed, and that run   *)
(* failed: a run that passes leaves none.                                   *)
NoThrowawayLeft == Free => dbs = leaked

(* Every run ends, passed or failed, and its trap has run.                  *)
RunsEnd == WF_vars(Create) /\ WF_vars(Restore) /\ WF_vars(Record) /\ WF_vars(Exit)
EveryRunEnds == RunsEnd => (~Free ~> Free)
=============================================================================
