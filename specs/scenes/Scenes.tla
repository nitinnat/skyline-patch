------------------------------- MODULE Scenes -------------------------------
\* Where the game is: the scene reducer in frontend/src/interior/scenes.ts, and the world in
\* frontend/src/farm/world.ts that runs one scene, fades between scenes on timers, and walks the gardener to the
\* cottage when furniture is to be placed. README.md says what is left out.
EXTENDS FiniteSets

CONSTANTS Buildings, Cottage

Farm == "farm"

VARIABLES
  scene,   \* farm, entering, inside or leaving
  where,   \* the building entered, stood in or left; Farm on the farm
  live,    \* the scenes running
  dark,    \* the veil is down
  fading,  \* the fade timer is running
  settle,  \* the short timer after a swap: none, lift (lifts the veil) or cottage (walks on towards the cottage)
  then,    \* the walk queued for after the swap: none or cottage
  act,     \* the step just taken
  errand   \* history: furniture is to be placed and the gardener is not in the cottage yet

vars == <<scene, where, live, dark, fading, settle, then, act, errand>>

TypeOK ==
  /\ scene \in {"farm", "entering", "inside", "leaving"}
  /\ where \in Buildings \cup {Farm}
  /\ live \subseteq Buildings \cup {Farm}
  /\ dark \in BOOLEAN /\ fading \in BOOLEAN /\ errand \in BOOLEAN
  /\ settle \in {"none", "lift", "cottage"}
  /\ then \in {"none", "cottage"}

Init ==
  /\ scene = "farm" /\ where = Farm /\ live = {Farm}
  /\ dark = FALSE /\ fading = FALSE /\ settle = "none" /\ then = "none" /\ errand = FALSE
  /\ act = [type |-> "init"]

\* The reducer takes a step, the veil drops, and the fade timer starts in place of any short timer. The scene keeps
\* running under the veil.
Fade(to, building) ==
  /\ scene' = to /\ where' = building
  /\ dark' = TRUE /\ fading' = TRUE /\ settle' = "none" /\ UNCHANGED live

\* He walks through a door, or the page sends him in.
Enter(building) ==
  /\ scene = "farm" /\ Fade("entering", building)
  /\ errand' = (errand /\ building = Cottage)
  /\ UNCHANGED then
  /\ act' = [type |-> "enter", to |-> building]

\* He walks out, or Arrange or a decoration to place takes him out to the farm.
Leave ==
  /\ scene = "inside" /\ Fade("leaving", where)
  /\ errand' = FALSE
  /\ UNCHANGED then
  /\ act' = [type |-> "leave"]

\* The page says a piece of furniture is to be placed. It says so again whenever the piece turns, which can be
\* mid-fade. While he is walking into another building, or out of any, the walk to the cottage waits for the swap.
Furnish ==
  LET elsewhere == scene = "inside" /\ where # Cottage
      arriving == scene = "entering" /\ where # Cottage IN
  /\ then' = (IF elsewhere \/ arriving \/ scene = "leaving" THEN "cottage" ELSE "none")
  /\ errand' = ~(scene = "inside" /\ where = Cottage)
  /\ IF elsewhere THEN Fade("leaving", where)
     ELSE IF scene = "farm" THEN Fade("entering", Cottage)
     ELSE UNCHANGED <<scene, where, live, dark, fading, settle>>
  /\ act' = [type |-> "furnish"]

\* The fade timer fires and the scenes swap behind the veil.
Faded ==
  /\ fading /\ fading' = FALSE
  /\ IF scene = "entering"
       THEN scene' = "inside" /\ live' = (live \ {Farm}) \cup {where} /\ UNCHANGED where
       ELSE scene' = "farm" /\ live' = (live \ {where}) \cup {Farm} /\ where' = Farm
  /\ settle' = (IF then = "cottage" THEN "cottage" ELSE "lift")
  /\ then' = "none"
  /\ errand' = (errand /\ ~(scene = "entering" /\ where = Cottage))
  /\ UNCHANGED dark
  /\ act' = [type |-> "timer"]

\* The short timer fires: the veil lifts, or the queued walk goes on. From the farm that is into the cottage. From the
\* building he has just walked into it is back out, with the cottage still queued.
Settle ==
  /\ settle # "none"
  /\ UNCHANGED errand
  /\ IF settle = "lift" THEN dark' = FALSE /\ settle' = "none" /\ UNCHANGED <<scene, where, live, fading, then>>
     ELSE IF scene = "farm" THEN Fade("entering", Cottage) /\ UNCHANGED then
     ELSE Fade("leaving", where) /\ then' = "cottage"
  /\ act' = [type |-> "timer"]

Next == Leave \/ Furnish \/ Faded \/ Settle \/ \E building \in Buildings : Enter(building)

Spec == Init /\ [][Next]_vars

OneScene == Cardinality(live) = 1
LiveMatches == live = {IF scene \in {"inside", "leaving"} THEN where ELSE Farm}
VeilCoversFade == fading => dark
QuietIsClear == ~fading /\ settle = "none" => ~dark
OneTimer == fading = (scene \in {"entering", "leaving"}) /\ ~(fading /\ settle # "none")
QueueOnlyBehindFade == then # "none" => fading /\ ~(scene = "entering" /\ where = Cottage)
QueuedWalkNotInCottage == settle = "cottage" => where # Cottage

SwapIsHidden == [][live' # live => dark]_vars
LeavingGoesToFarm == [][scene = "leaving" => scene' \in {"leaving", "farm"}]_vars
EnteringGoesInside == [][scene = "entering" => scene' = "entering" \/ (scene' = "inside" /\ where' = where)]_vars

\* Timers fire. Nothing is assumed of the owner.
TimersFire == WF_vars(Faded) /\ WF_vars(Settle)

FadeCompletes == TimersFire => (fading ~> ~fading)
EnterArrives == TimersFire => ((scene = "entering") ~> (scene = "inside"))
LeaveReturns == TimersFire => ((scene = "leaving") ~> (scene = "farm"))
QueueSurvivesArrival == TimersFire => ((scene = "entering" /\ then = "cottage") ~> (settle = "cottage"))
ErrandArrives == TimersFire => (errand ~> ~errand)
=============================================================================
