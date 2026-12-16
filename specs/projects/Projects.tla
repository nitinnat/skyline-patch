------------------------------ MODULE Projects ------------------------------
(* Claiming a Garden Project: claim_project of                               *)
(* backend/app/projects/service.py, which pays the purse through a project   *)
(* quest and grants the project's landmark (grant_landmark of                *)
(* backend/app/farm/landmarks.py). A seasonal project, such as Winter Keeper,*)
(* counts what happened in its season's latest run and is claimed once for   *)
(* each year that run starts in; any other has one year. What it counts      *)
(* rises and falls (a pick, a frost night, and their undo) while claims run, *)
(* and claims interleave.                                                    *)
EXTENDS Integers, FiniteSets

CONSTANTS
    Txs,      \* concurrent claims
    Target,   \* what the project's step needs
    Years     \* the season-years the model runs through: 1 for a project without a season

VARIABLES
    year,        \* the season-year whose run the project counts now
    have,        \* what that run has counted, capped at the target as the project shows it
    claims,      \* how many claims each season-year has committed
    coins,       \* the garden's coins, counted in purses
    landmark,    \* how many of the project's landmark the garden owns
    gardenLock,  \* which claim holds the garden row
    tx,          \* each claim's own state
    earned,      \* the season-years whose run reached the target at some point: history, for ClaimsEarned
    act

vars == <<year, have, claims, coins, landmark, gardenLock, tx, earned, act>>

None == "none"
Idle == [pc |-> "idle", year |-> 0]

Init ==
    /\ year = 1
    /\ have = 0
    /\ claims = [y \in 1..Years |-> 0]
    /\ coins = 0
    /\ landmark = 0
    /\ gardenLock = None
    /\ tx = [t \in Txs |-> Idle]
    /\ earned = {}
    /\ act = [type |-> "init"]

(* What the project counts: a first harvest, a frost night sheltered.        *)
Gain ==
    /\ have < Target
    /\ have' = have + 1
    /\ earned' = IF have + 1 = Target THEN earned \cup {year} ELSE earned
    /\ act' = [type |-> "gain"]
    /\ UNCHANGED <<year, claims, coins, landmark, gardenLock, tx>>

(* An undo of what was counted, before or after the claim.                  *)
Lose ==
    /\ have > 0
    /\ have' = have - 1
    /\ act' = [type |-> "lose"]
    /\ UNCHANGED <<year, claims, coins, landmark, gardenLock, tx, earned>>

(* The season comes round again: its new run starts counting from nothing.  *)
NextSeason ==
    /\ year < Years
    /\ year' = year + 1
    /\ have' = 0
    /\ act' = [type |-> "season"]
    /\ UNCHANGED <<claims, coins, landmark, gardenLock, tx, earned>>

(* The claim locks the garden row first, then reads the facts and the claims *)
(* under it: a second claim waits here and finds the first one's row.        *)
Lock(t) ==
    /\ tx[t].pc = "idle"
    /\ gardenLock = None
    /\ gardenLock' = t
    /\ tx' = [tx EXCEPT ![t] = IF claims[year] > 0 \/ have < Target
                                THEN [pc |-> "refused", year |-> year]
                                ELSE [pc |-> "write", year |-> year]]
    /\ act' = [type |-> "claim", tx |-> t]
    /\ UNCHANGED <<year, have, claims, coins, landmark, earned>>

(* The claim row, the quest's purse and the landmark commit together. The    *)
(* landmark's request id is fixed, so a second season-year owns no second.   *)
Commit(t) ==
    /\ tx[t].pc = "write"
    /\ claims' = [claims EXCEPT ![tx[t].year] = @ + 1]
    /\ coins' = coins + 1
    /\ landmark' = 1
    /\ gardenLock' = None
    /\ tx' = [tx EXCEPT ![t].pc = "done"]
    /\ act' = [type |-> "commit", tx |-> t]
    /\ UNCHANGED <<year, have, earned>>

(* A refused claim rolls back, which lets the garden row go.                *)
Finish(t) ==
    /\ tx[t].pc \in {"done", "refused"}
    /\ gardenLock' = IF gardenLock = t THEN None ELSE gardenLock
    /\ tx' = [tx EXCEPT ![t] = Idle]
    /\ act' = [type |-> "finish", tx |-> t]
    /\ UNCHANGED <<year, have, claims, coins, landmark, earned>>

Next ==
    \/ Gain \/ Lose \/ NextSeason
    \/ \E t \in Txs : Lock(t) \/ Commit(t) \/ Finish(t)

Spec == Init /\ [][Next]_vars

-----------------------------------------------------------------------------
TypeOK ==
    /\ year \in 1..Years
    /\ have \in 0..Target
    /\ claims \in [1..Years -> Nat]
    /\ coins \in Nat
    /\ landmark \in Nat
    /\ gardenLock \in Txs \cup {None}
    /\ \A t \in Txs : tx[t].pc \in {"idle", "write", "done", "refused"}

ClaimedOnce == \A y \in 1..Years : claims[y] <= 1
(* One purse for each season-year claimed, however often it is claimed.     *)
PaidOnce == coins = Cardinality({y \in 1..Years : claims[y] > 0})
LandmarkOnce == landmark = IF coins = 0 THEN 0 ELSE 1
(* Only a run that reached the target is ever claimed.                      *)
ClaimsEarned == \A y \in 1..Years : claims[y] > 0 => y \in earned
(* A claim for an earlier year is never made: the claim reads the year it   *)
(* commits.                                                                 *)
NoClaimAhead == \A y \in 1..Years : claims[y] > 0 => y <= year

ClaimsStay == [][\A y \in 1..Years : claims[y] <= claims'[y]]_vars
LandmarkStays == [][landmark <= landmark']_vars

(* A claim holding the garden row commits or rolls back. One waiting for it *)
(* gets it in the end: PostgreSQL queues lock waiters in order.             *)
ClaimsRun == \A t \in Txs : SF_vars(Lock(t)) /\ WF_vars(Commit(t)) /\ WF_vars(Finish(t))

EveryClaimEnds == ClaimsRun => \A t \in Txs : tx[t].pc # "idle" ~> tx[t].pc = "idle"
NoLockIsKept == ClaimsRun => gardenLock # None ~> gardenLock = None
=============================================================================
