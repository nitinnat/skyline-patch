------------------------------- MODULE Laptop -------------------------------
(* Laptop rights, in backend/app/pairing/access.py and backend/app/gate.py:  *)
(* a browser gets them by exchanging a one-time link, which only             *)
(* bin/open-game makes, on the laptop's own listener. Reaching that listener *)
(* is not enough: other containers on the laptop reach it too. The exchange  *)
(* uses the link up in one database transaction, so every step is atomic.    *)
EXTENDS Naturals, FiniteSets

CONSTANTS
    Browsers,
    Life,       \* ticks a link lasts
    MaxTime,
    MaxLinks

VARIABLES
    now,
    link,      \* the number of the latest link; 0 before the first
    live,      \* the link has not been used or replaced
    expires,
    holds,     \* the browsers whose cookie names a stored browser
    opened,    \* the browsers each link has opened
    act        \* the step just taken

vars == <<now, link, live, expires, holds, opened, act>>

Links == 1..MaxLinks
Listeners == {"laptop", "network"}
Open == live /\ now < expires

(* What the gate answers a browser on a listener.                            *)
Rights(b, at) == IF at = "laptop" /\ b \in holds THEN "local" ELSE "none"

Init ==
    /\ now = 0
    /\ link = 0
    /\ live = FALSE
    /\ expires = 0
    /\ holds = {}
    /\ opened = [l \in Links |-> {}]
    /\ act = [type |-> "init"]

(* bin/open-game, run by someone who controls Docker on the laptop. No       *)
(* request can take this step. A new link replaces the last.                 *)
Mint ==
    /\ link < MaxLinks
    /\ now + Life <= MaxTime
    /\ link' = link + 1
    /\ live' = TRUE
    /\ expires' = now + Life
    /\ act' = [type |-> "mint"]
    /\ UNCHANGED <<now, holds, opened>>

(* A browser posts the link's token. On the laptop's listener, while the     *)
(* link is open, that uses the link up and the browser holds a cookie from   *)
(* then on; one that already holds one keeps it. On the network's listener   *)
(* it changes nothing, which is a step here so that it is tried everywhere.  *)
Exchange(b, at) ==
    /\ act' = [type |-> "exchange", browser |-> b, listener |-> at]
    /\ IF at = "laptop"
       THEN /\ Open
            /\ live' = FALSE
            /\ expires' = 0
            /\ holds' = holds \cup {b}
            /\ opened' = [opened EXCEPT ![link] = @ \cup {b}]
            /\ UNCHANGED <<now, link>>
       ELSE UNCHANGED <<now, link, live, expires, holds, opened>>

(* The laptop removes a browser in Setup.                                    *)
Remove(b) ==
    /\ b \in holds
    /\ holds' = holds \ {b}
    /\ act' = [type |-> "remove", browser |-> b]
    /\ UNCHANGED <<now, link, live, expires, opened>>

Tick ==
    /\ now < MaxTime
    /\ now' = now + 1
    /\ act' = [type |-> "tick"]
    /\ UNCHANGED <<link, live, expires, holds, opened>>

Next ==
    \/ Mint
    \/ \E b \in Browsers : (\E at \in Listeners : Exchange(b, at)) \/ Remove(b)
    \/ Tick

Spec == Init /\ [][Next]_vars

-----------------------------------------------------------------------------

TypeOK ==
    /\ now \in 0..MaxTime
    /\ link \in 0..MaxLinks
    /\ live \in BOOLEAN
    /\ expires \in 0..MaxTime
    /\ holds \subseteq Browsers
    /\ opened \in [Links -> SUBSET Browsers]

SingleUse == \A l \in Links : Cardinality(opened[l]) <= 1
UsedMeansClosed == link > 0 /\ opened[link] # {} => ~live
OnlyMintedLinksOpen == \A l \in Links : l > link => opened[l] = {}

(* No browser has laptop rights unless a link opened it, on any listener.    *)
NoRightsWithoutALink ==
    \A b \in Browsers : \A at \in Listeners :
        Rights(b, at) = "local" => \E l \in Links : b \in opened[l]
NeverOnTheNetwork == \A b \in Browsers : Rights(b, "network") = "none"

(* A browser comes to hold a cookie only by an open link on the laptop.      *)
OpensOnlyOnTheLaptopWhileOpen ==
    [][~(holds' \subseteq holds) => Open /\ act'.type = "exchange" /\ act'.listener = "laptop"]_vars
ReplacedLinksStayShut ==
    [][\A l \in Links : l < link => opened'[l] = opened[l]]_vars

(* A link that has shut never opens again.                                   *)
ShutForGood == [][\A l \in Links : link = l /\ ~Open /\ link' = l => ~Open']_vars

(* Time passes. Nothing else is assumed: nobody has to use a link.           *)
EveryLinkCloses ==
    WF_vars(Tick) => \A l \in Links : (link = l /\ Open) ~> ~(link = l /\ Open)
=============================================================================
