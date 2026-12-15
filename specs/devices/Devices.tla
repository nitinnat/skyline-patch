------------------------------ MODULE Devices ------------------------------
(* A paired device's life after pairing, in backend/app/pairing/access.py   *)
(* and backend/app/gate.py: admitted while live, refused once unseen too    *)
(* long, too old or removed, and free to pair again. A request is two steps *)
(* of the gate, the read that admits the device and the write that records  *)
(* it was seen, and the laptop can remove the device between them. A        *)
(* refusal asks the phone to delete its cookie, which it may not do.        *)
EXTENDS Naturals

CONSTANTS
    Idle,   \* ticks unseen after which a device lapses
    Life    \* ticks after pairing after which a device lapses

VARIABLES
    paired,  \* the phone's cookie names a stored device
    age,     \* ticks since it paired, up to Life
    since,   \* ticks since it was last seen, up to Idle; 0 is within the tick
    tx,      \* the phone's request under way
    answer,  \* the gate's answer to the last request
    act      \* the step just taken

vars == <<paired, age, since, tx, answer, act>>

Min(a, b) == IF a < b THEN a ELSE b
Live == paired /\ age < Life /\ since < Idle
Resting == tx["r"].pc = "idle"
Forget == paired' = FALSE /\ age' = 0 /\ since' = 0

Init ==
    /\ paired = FALSE
    /\ age = 0
    /\ since = 0
    /\ tx = [r |-> [pc |-> "idle"]]
    /\ answer = "none"
    /\ act = [type |-> "init"]

(* A new challenge pairs the phone afresh, whether or not it is live.        *)
Pair ==
    /\ Resting
    /\ paired' = TRUE /\ age' = 0 /\ since' = 0
    /\ act' = [type |-> "pair"]
    /\ UNCHANGED <<tx, answer>>

(* The laptop removes a device at any moment, mid-request included.          *)
Remove ==
    /\ paired
    /\ Forget
    /\ act' = [type |-> "remove"]
    /\ UNCHANGED <<tx, answer>>

(* The gate reads the clock once a request, so time moves between requests.  *)
Tick ==
    /\ Resting /\ paired
    /\ age' = Min(age + 1, Life) /\ since' = Min(since + 1, Idle)
    /\ act' = [type |-> "tick"]
    /\ UNCHANGED <<paired, tx, answer>>

(* The read. A live device already seen within the tick needs no write. A    *)
(* refusal asks the phone to delete its cookie. One that keeps it, ignoring  *)
(* the deletion or never receiving it, still names its old device, which     *)
(* stays refused; one that deletes it names no device until it pairs again.  *)
Request ==
    /\ Resting
    /\ \E kept \in BOOLEAN :
        /\ act' = [type |-> "request", tx |-> "r", kept |-> kept]
        /\ IF ~Live
           THEN /\ tx' = tx /\ answer' = "refused"
                /\ IF kept THEN UNCHANGED <<paired, age, since>> ELSE Forget
           ELSE /\ IF since > 0
                   THEN tx' = [tx EXCEPT !["r"].pc = "write"] /\ answer' = "pending"
                   ELSE tx' = tx /\ answer' = "admitted"
                /\ UNCHANGED <<paired, age, since>>

(* The write names the device's row. If the laptop removed it after the      *)
(* read, nothing is updated and the request is refused. The cookie it asks   *)
(* the phone to delete already names no device.                              *)
Write ==
    /\ tx["r"].pc = "write"
    /\ tx' = [tx EXCEPT !["r"].pc = "idle"]
    /\ act' = [type |-> "write", tx |-> "r"]
    /\ IF paired THEN since' = 0 /\ answer' = "admitted" ELSE since' = since /\ answer' = "refused"
    /\ UNCHANGED <<paired, age>>

Next == Pair \/ Remove \/ Tick \/ Request \/ Write

Spec == Init /\ [][Next]_vars

-----------------------------------------------------------------------------

TypeOK ==
    /\ paired \in BOOLEAN
    /\ age \in 0..Life /\ since \in 0..Idle
    /\ tx["r"].pc \in {"idle", "write"}
    /\ answer \in {"none", "pending", "admitted", "refused"}

ForgottenWhenRemoved == ~paired => age = 0 /\ since = 0
SeenSincePairing == since <= age
WritesOnlyForTheLive == tx["r"].pc = "write" => Live \/ ~paired

(* A removed or expired device is never admitted, at the read or the write.  *)
NeverAdmitsTheGone == [][act'.type \in {"request", "write"} /\ answer' = "admitted" => Live']_vars

(* Only a new pairing brings back a device that lapsed or was removed.       *)
StaysGone == [][~Live /\ Live' => act'.type = "pair"]_vars

(* Every request ends, and a removed or expired phone can always pair again. *)
EveryRequestEnds == WF_vars(Write) => [](tx["r"].pc = "write" => <>Resting)
PairsAgain == WF_vars(Write) /\ WF_vars(Pair) => [](~Live => <>Live)
=============================================================================
