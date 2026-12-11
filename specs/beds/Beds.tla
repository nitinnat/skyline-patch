-------------------------------- MODULE Beds --------------------------------
(* One raised bed of backend/app/beds: its size, the squares its plantings   *)
(* cover, and the two requests that change them. Each request is a database  *)
(* transaction that reads, takes row locks and commits, so two of them can   *)
(* interleave.                                                               *)
EXTENDS Naturals, FiniteSets

CONSTANTS
    MaxW, MaxH,      \* the size the bed was bought at, its largest
    Txs,             \* concurrent requests
    ReadUnderLock    \* TRUE: the code as it is. FALSE: the code before the fix, kept to show the race.

VARIABLES
    size,       \* the bed's committed size, as a rectangle at the corner
    plantings,  \* the committed plantings, each the rectangle of squares it covers
    potLock,    \* which request holds the row lock on the bed's pot
    areaLock,   \* which request holds the row lock on the bed's area
    tx,         \* each request's own state
    act         \* the step just taken

vars == <<size, plantings, potLock, areaLock, tx, act>>

None == "none"
Zero == [x |-> 0, y |-> 0, w |-> 0, h |-> 0]
Rects == {r \in [x : 0..MaxW - 1, y : 0..MaxH - 1, w : 1..MaxW, h : 1..MaxH] :
            r.x + r.w <= MaxW /\ r.y + r.h <= MaxH}
Sizes == {r \in Rects : r.x = 0 /\ r.y = 0}
Inside(r, bed) == r.x + r.w <= bed.w /\ r.y + r.h <= bed.h
Overlap(a, b) == a.x < b.x + b.w /\ b.x < a.x + a.w /\ a.y < b.y + b.h /\ b.y < a.y + a.h

Idle == [pc |-> "idle", op |-> None, arg |-> Zero, seen |-> Zero]
Step(t, pc) == tx' = [tx EXCEPT ![t].pc = pc] /\ act' = [type |-> pc, tx |-> t]

Init ==
    /\ size = [x |-> 0, y |-> 0, w |-> MaxW, h |-> MaxH]
    /\ plantings = {}
    /\ potLock = None
    /\ areaLock = None
    /\ tx = [t \in Txs |-> Idle]
    /\ act = [type |-> "init"]

(* plant_squares: the bed is read, its pot is locked, and the squares are     *)
(* checked against the bed's size and its live plantings.                     *)
StartPlant(t, r) ==
    /\ tx[t].pc = "idle"
    /\ tx' = [tx EXCEPT ![t] = [pc |-> "read", op |-> "plant", arg |-> r, seen |-> size]]
    /\ act' = [type |-> "plant", tx |-> t, at |-> r]
    /\ UNCHANGED <<size, plantings, potLock, areaLock>>

PlantCheck(t) ==
    /\ tx[t].pc = "read" /\ tx[t].op = "plant"
    /\ potLock = None
    /\ LET bed == IF ReadUnderLock THEN size ELSE tx[t].seen
           free == Inside(tx[t].arg, bed) /\ \A p \in plantings : ~Overlap(p, tx[t].arg)
       IN  IF free THEN potLock' = t /\ Step(t, "write")
                   ELSE potLock' = potLock /\ Step(t, "refused")
    /\ UNCHANGED <<size, plantings, areaLock>>

PlantCommit(t) ==
    /\ tx[t].pc = "write" /\ tx[t].op = "plant"
    /\ plantings' = plantings \cup {tx[t].arg}
    /\ potLock' = None
    /\ Step(t, "done")
    /\ UNCHANGED <<size, areaLock>>

(* update_area with fit_bed: the area is locked, every planting must lie      *)
(* inside the new size, and the pot's size is written with the area's.        *)
StartResize(t, s) ==
    /\ tx[t].pc = "idle"
    /\ areaLock = None
    /\ areaLock' = t
    /\ tx' = [tx EXCEPT ![t] = [pc |-> "read", op |-> "resize", arg |-> s, seen |-> Zero]]
    /\ act' = [type |-> "resize", tx |-> t, to |-> s]
    /\ UNCHANGED <<size, plantings, potLock>>

ResizeCheck(t) ==
    /\ tx[t].pc = "read" /\ tx[t].op = "resize"
    /\ ReadUnderLock => potLock = None
    /\ IF \A p \in plantings : Inside(p, tx[t].arg)
       THEN /\ potLock' = IF ReadUnderLock THEN t ELSE potLock
            /\ areaLock' = areaLock
            /\ Step(t, "checked")
       ELSE /\ potLock' = potLock
            /\ areaLock' = None
            /\ Step(t, "refused")
    /\ UNCHANGED <<size, plantings>>

ResizeWrite(t) ==
    /\ tx[t].pc = "checked"
    /\ potLock \in {None, t}
    /\ potLock' = t
    /\ Step(t, "write")
    /\ UNCHANGED <<size, plantings, areaLock>>

ResizeCommit(t) ==
    /\ tx[t].pc = "write" /\ tx[t].op = "resize"
    /\ size' = tx[t].arg
    /\ potLock' = None
    /\ areaLock' = None
    /\ Step(t, "done")
    /\ UNCHANGED plantings

Finish(t) ==
    /\ tx[t].pc \in {"done", "refused"}
    /\ tx' = [tx EXCEPT ![t] = Idle]
    /\ act' = [type |-> "finish", tx |-> t]
    /\ UNCHANGED <<size, plantings, potLock, areaLock>>

(* Removing a planting's plant, which queues on the pot like a planting.      *)
Clear(r) ==
    /\ r \in plantings
    /\ potLock = None
    /\ plantings' = plantings \ {r}
    /\ act' = [type |-> "clear", at |-> r]
    /\ UNCHANGED <<size, potLock, areaLock, tx>>

Next ==
    \/ \E t \in Txs :
        \/ \E r \in Rects : StartPlant(t, r)
        \/ \E s \in Sizes : StartResize(t, s)
        \/ PlantCheck(t) \/ PlantCommit(t)
        \/ ResizeCheck(t) \/ ResizeWrite(t) \/ ResizeCommit(t)
        \/ Finish(t)
    \/ \E r \in Rects : Clear(r)

Spec == Init /\ [][Next]_vars

-----------------------------------------------------------------------------
TypeOK ==
    /\ size \in Sizes
    /\ plantings \subseteq Rects
    /\ potLock \in Txs \cup {None}
    /\ areaLock \in Txs \cup {None}
    /\ \A t \in Txs :
        /\ tx[t].pc \in {"idle", "read", "checked", "write", "done", "refused"}
        /\ tx[t].op \in {None, "plant", "resize"}

NoOverlap == \A a, b \in plantings : a # b => ~Overlap(a, b)
InsideBed == \A p \in plantings : Inside(p, size)
LocksHeldByWriters ==
    /\ potLock # None => tx[potLock].pc \in {"checked", "write"}
    /\ areaLock # None => tx[areaLock].op = "resize" /\ tx[areaLock].pc \in {"read", "checked", "write"}

(* A resize changes the bed and leaves every planting as it was.              *)
ResizeKeepsPlantings == [][size' # size => plantings' = plantings]_vars

(* A request that holds what it needs goes on (weak fairness). One that waits *)
(* for a row lock gets it in the end, however often others take it first      *)
(* (strong fairness): PostgreSQL queues lock waiters in order.                *)
RequestsRun ==
    \A t \in Txs :
        /\ WF_vars(PlantCommit(t)) /\ WF_vars(ResizeCommit(t)) /\ WF_vars(Finish(t))
        /\ SF_vars(PlantCheck(t)) /\ SF_vars(ResizeCheck(t)) /\ SF_vars(ResizeWrite(t))

EveryRequestEnds == RequestsRun => \A t \in Txs : tx[t].pc # "idle" ~> tx[t].pc = "idle"
=============================================================================
