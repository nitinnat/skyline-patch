------------------------------- MODULE Picks --------------------------------
(* The picks and feeds in a plant's journal: pick of                         *)
(* backend/app/journal/router.py, feed_pot and undo_answers of               *)
(* backend/app/quests/actions.py, and owned_logs of                          *)
(* backend/app/journal/service.py, which says whose each entry is. Plants    *)
(* are sown in a tray, potted up into a pot, picked, fed and removed, and    *)
(* the pot replanted; entries are undone on the day they were given.         *)
EXTENDS Integers, Sequences, FiniteSets

CONSTANTS
    Plants,    \* 1..N, in the order they are sown, as the database numbers them
    MaxLogs,   \* how many picks and feeds the model writes
    MaxDay

VARIABLES
    day,
    home,      \* where each plant is: "none" before it is sown, "tray" or "pot", and whether it was removed there
    logs,      \* the picks and feeds in the order written: what, which day, which pot, and the plant named or 0
    owns,      \* the entries each plant's journal counts as its own
    arrived,   \* how many entries were written before each plant came to the pot it is in: history
    left,      \* how many entries were written before each plant was removed, or -1: history
    act

vars == <<day, home, logs, owns, arrived, left, act>>

Undone == [kind |-> "undone", day |-> 0, pot |-> "none", plant |-> 0]
Live(pot) == {p \in Plants : home[p] = [pot |-> pot, gone |-> FALSE]}

Init ==
    /\ day = 1
    /\ home = [p \in Plants |-> [pot |-> "none", gone |-> FALSE]]
    /\ logs = <<>>
    /\ owns = [p \in Plants |-> {}]
    /\ arrived = [p \in Plants |-> 0]
    /\ left = [p \in Plants |-> -1]
    /\ act = [type |-> "init"]

Sow(p) ==
    /\ home[p].pot = "none"
    /\ \A q \in Plants : q < p => home[q].pot # "none"
    /\ home' = [home EXCEPT ![p].pot = "tray"]
    /\ arrived' = [arrived EXCEPT ![p] = Len(logs)]
    /\ act' = [type |-> "sow", plant |-> p]
    /\ UNCHANGED <<day, logs, owns, left>>

(* The seedlings move as the same plant: the entries that name it go with it, *)
(* and the tray's own stay with the tray.                                    *)
PotUp(p) ==
    /\ p \in Live("tray")
    /\ home' = [home EXCEPT ![p].pot = "pot"]
    /\ owns' = [owns EXCEPT ![p] = {i \in @ : logs[i].plant = p}]
    /\ arrived' = [arrived EXCEPT ![p] = Len(logs)]
    /\ act' = [type |-> "potUp", plant |-> p]
    /\ UNCHANGED <<day, logs, left>>

(* Removed from the tray or the pot, so another can take its place. Its     *)
(* journal keeps what it had.                                                *)
Remove(p) ==
    /\ home[p].pot # "none" /\ ~home[p].gone
    /\ home' = [home EXCEPT ![p].gone = TRUE]
    /\ left' = [left EXCEPT ![p] = Len(logs)]
    /\ act' = [type |-> "remove", plant |-> p]
    /\ UNCHANGED <<day, logs, owns, arrived>>

(* An entry names the plant when it is about one, and is the pot's otherwise: *)
(* then every plant in the pot owns it.                                      *)
Write(kind, pot, named) ==
    /\ logs' = Append(logs, [kind |-> kind, day |-> day, pot |-> pot, plant |-> named])
    /\ owns' = [p \in Plants |-> IF p = named \/ (named = 0 /\ p \in Live(pot))
                                 THEN owns[p] \cup {Len(logs) + 1} ELSE owns[p]]

Pick(p) ==
    /\ p \in Live("pot")
    /\ Len(logs) < MaxLogs
    /\ Write("pick", "pot", p)
    /\ act' = [type |-> "pick", plant |-> p]
    /\ UNCHANGED <<day, home, arrived, left>>

(* A pot is fed once a day: a second feed finds one its plants own already.  *)
(* A pot with one plant names it.                                            *)
Feed(pot) ==
    /\ Live(pot) # {}
    /\ Len(logs) < MaxLogs
    /\ ~\E p \in Live(pot) : \E i \in owns[p] : logs[i].kind = "feed" /\ logs[i].day = day
    /\ Write("feed", pot, IF Cardinality(Live(pot)) = 1 THEN CHOOSE p \in Live(pot) : TRUE ELSE 0)
    /\ act' = [type |-> "feed", pot |-> pot]
    /\ UNCHANGED <<day, home, arrived, left>>

(* Only today's entries are undone, each once. The row goes.                 *)
Undo(i) ==
    /\ i \in 1..Len(logs)
    /\ logs[i].kind # "undone"
    /\ logs[i].day = day
    /\ logs' = [logs EXCEPT ![i] = Undone]
    /\ owns' = [p \in Plants |-> owns[p] \ {i}]
    /\ act' = [type |-> "undo", log |-> i]
    /\ UNCHANGED <<day, home, arrived, left>>

NextDay ==
    /\ day < MaxDay
    /\ day' = day + 1
    /\ act' = [type |-> "day"]
    /\ UNCHANGED <<home, logs, owns, arrived, left>>

Next ==
    \/ \E p \in Plants : Sow(p) \/ PotUp(p) \/ Remove(p) \/ Pick(p)
    \/ \E pot \in {"tray", "pot"} : Feed(pot)
    \/ \E i \in 1..MaxLogs : Undo(i)
    \/ NextDay

Spec == Init /\ [][Next]_vars

-----------------------------------------------------------------------------
TypeOK ==
    /\ day \in 1..MaxDay
    /\ home \in [Plants -> [pot : {"none", "tray", "pot"}, gone : BOOLEAN]]
    /\ Len(logs) <= MaxLogs
    /\ \A i \in 1..Len(logs) : logs[i].kind \in {"pick", "feed", "undone"}
    /\ owns \in [Plants -> SUBSET (1..Len(logs))]

(* Whose an entry is, said once and for all: one that names a plant is that  *)
(* plant's wherever it goes; one that names none is each plant's that was in *)
(* that pot when it was written, and is in it still or was removed from it.  *)
OwnedExactly ==
    \A p \in Plants, i \in 1..Len(logs) :
        i \in owns[p] <=>
            /\ logs[i].kind # "undone"
            /\ \/ logs[i].plant = p
               \/ /\ logs[i].plant = 0
                  /\ logs[i].pot = home[p].pot
                  /\ arrived[p] < i
                  /\ left[p] = -1 \/ i <= left[p]

Harvests(p) == Cardinality({i \in owns[p] : logs[i].kind = "pick"})
Feeds(p) == Cardinality({i \in owns[p] : logs[i].kind = "feed"})
HarvestsNeverNegative == \A p \in Plants : Harvests(p) >= 0 /\ Feeds(p) >= 0
(* A harvest is counted for the plant picked, and no other.                 *)
PickedPlantOnly == \A p \in Plants : \A i \in owns[p] : logs[i].kind = "pick" => logs[i].plant = p
(* No plant owns two feeds of one day.                                       *)
FedOncePerDay ==
    \A p \in Plants : \A i, j \in owns[p] :
        i # j /\ logs[i].kind = "feed" /\ logs[j].kind = "feed" => logs[i].day # logs[j].day

(* A removed plant's journal only ever loses an entry to an undo.            *)
RemovedKeepsItsJournal == [][\A p \in Plants : home[p].gone => owns'[p] \subseteq owns[p]]_vars
(* An entry is undone at most once, and only on its own day.                 *)
UndoneOnceOnItsDay ==
    [][\A i \in 1..Len(logs) :
        /\ logs[i].kind = "undone" => logs'[i].kind = "undone"
        /\ logs[i].kind # "undone" /\ logs'[i].kind = "undone" => logs[i].day = day]_vars
(* A count only falls by an undo of what it counted.                         *)
CountsFallOnlyByUndo ==
    [][\A p \in Plants : Harvests(p)' < Harvests(p) \/ Feeds(p)' < Feeds(p) => act'.type \in {"undo", "potUp"}]_vars

(* With the days going on, every entry ends up past undoing.                 *)
DaysPass == WF_vars(NextDay)
EntriesSettle == DaysPass => <>[](\A i \in 1..Len(logs) : logs[i].kind # "undone" => logs[i].day < day \/ day = MaxDay)
=============================================================================
