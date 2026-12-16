------------------------------- MODULE Larder -------------------------------
(* The larder: what was picked of one crop, less what the kitchen took. A    *)
(* batch (make_batch of backend/app/kitchen/book.py) takes from it; a pick's *)
(* count corrected (set_amount of backend/app/journal/router.py) or the pick *)
(* undone (undo_answers) changes what was picked. Each is a transaction: a   *)
(* batch locks the garden row, then reads the larder; a correction or an    *)
(* undo changes the pick's row, then locks the garden row and checks that   *)
(* the larder still covers what the kitchen took (refuse_overdrawn of        *)
(* backend/app/kitchen/larder.py).                                           *)
EXTENDS Integers, FiniteSets

CONSTANTS
    Picks,     \* the picks' rows
    Amounts,   \* what a pick can count
    BatchTakes, \* what a batch takes
    Txs,
    Checked    \* TRUE: corrections and undos are checked. FALSE: not, kept to show what the check prevents.

VARIABLES
    picks,       \* each pick's committed count, 0 before it is picked or once it is undone
    used,        \* what the kitchen has taken, committed
    rowLock,     \* which transaction holds each pick's row
    gardenLock,
    tx,
    act

vars == <<picks, used, rowLock, gardenLock, tx, act>>

None == "none"
Idle == [pc |-> "idle", pick |-> 0, amount |-> 0]

RECURSIVE SumOver(_, _)
SumOver(f, S) == IF S = {} THEN 0 ELSE LET i == CHOOSE i \in S : TRUE IN f[i] + SumOver(f, S \ {i})
Stock == SumOver(picks, Picks) - used

Init ==
    /\ picks = [i \in Picks |-> 0]
    /\ used = 0
    /\ rowLock = [i \in Picks |-> None]
    /\ gardenLock = None
    /\ tx = [t \in Txs |-> Idle]
    /\ act = [type |-> "init"]

Pick(i, a) ==
    /\ picks[i] = 0 /\ rowLock[i] = None
    /\ picks' = [picks EXCEPT ![i] = a]
    /\ act' = [type |-> "pick", pick |-> i, amount |-> a]
    /\ UNCHANGED <<used, rowLock, gardenLock, tx>>

(* The UPDATE or DELETE of the pick's row, which waits for its row lock. A   *)
(* count of 0 is the undo.                                                    *)
Correct(t, i, a) ==
    /\ tx[t].pc = "idle" /\ rowLock[i] = None
    /\ picks[i] > 0 /\ a # picks[i]
    /\ rowLock' = [rowLock EXCEPT ![i] = t]
    /\ tx' = [tx EXCEPT ![t] = [pc |-> "check", pick |-> i, amount |-> a]]
    /\ act' = [type |-> "correct", tx |-> t, pick |-> i, amount |-> a]
    /\ UNCHANGED <<picks, used, gardenLock>>

(* refuse_overdrawn: the garden row, then the larder with this change in it. *)
Check(t) ==
    /\ tx[t].pc = "check" /\ gardenLock = None
    /\ gardenLock' = t
    /\ tx' = [tx EXCEPT ![t].pc =
                IF ~Checked \/ Stock - picks[tx[t].pick] + tx[t].amount >= 0 THEN "commit" ELSE "refused"]
    /\ act' = [type |-> "check", tx |-> t]
    /\ UNCHANGED <<picks, used, rowLock>>

Batch(t) ==
    /\ tx[t].pc = "idle"
    /\ tx' = [tx EXCEPT ![t] = [pc |-> "take", pick |-> 0, amount |-> BatchTakes]]
    /\ act' = [type |-> "batch", tx |-> t]
    /\ UNCHANGED <<picks, used, rowLock, gardenLock>>

(* make_batch: the garden row, then the larder.                              *)
Take(t) ==
    /\ tx[t].pc = "take" /\ gardenLock = None
    /\ gardenLock' = t
    /\ tx' = [tx EXCEPT ![t].pc = IF Stock >= tx[t].amount THEN "commit" ELSE "refused"]
    /\ act' = [type |-> "take", tx |-> t]
    /\ UNCHANGED <<picks, used, rowLock>>

Release(t) ==
    /\ rowLock' = [i \in Picks |-> IF rowLock[i] = t THEN None ELSE rowLock[i]]
    /\ gardenLock' = IF gardenLock = t THEN None ELSE gardenLock
    /\ tx' = [tx EXCEPT ![t] = Idle]

Commit(t) ==
    /\ tx[t].pc = "commit"
    /\ IF tx[t].pick = 0
       THEN /\ used' = used + tx[t].amount /\ picks' = picks
       ELSE /\ picks' = [picks EXCEPT ![tx[t].pick] = tx[t].amount] /\ used' = used
    /\ Release(t)
    /\ act' = [type |-> "commit", tx |-> t]

Refuse(t) ==
    /\ tx[t].pc = "refused"
    /\ Release(t)
    /\ act' = [type |-> "refuse", tx |-> t]
    /\ UNCHANGED <<picks, used>>

Next ==
    \/ \E i \in Picks, a \in Amounts : Pick(i, a)
    \/ \E t \in Txs :
        \/ \E i \in Picks, a \in {0} \cup Amounts : Correct(t, i, a)
        \/ Batch(t)
        \/ Check(t) \/ Take(t) \/ Commit(t) \/ Refuse(t)

Spec == Init /\ [][Next]_vars

-----------------------------------------------------------------------------
TypeOK ==
    /\ picks \in [Picks -> {0} \cup Amounts]
    /\ used \in Nat
    /\ gardenLock \in Txs \cup {None}

LarderNeverNegative == Stock >= 0
(* What the kitchen took stays taken.                                       *)
UsedStays == [][used <= used']_vars

TxsRun == \A t \in Txs : SF_vars(Check(t)) /\ SF_vars(Take(t)) /\ WF_vars(Commit(t)) /\ WF_vars(Refuse(t))
EveryChangeEnds == TxsRun => \A t \in Txs : tx[t].pc # "idle" ~> tx[t].pc = "idle"
=============================================================================
