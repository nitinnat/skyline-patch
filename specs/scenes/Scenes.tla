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
  settle,  \* the short timer after a swap: none, lift (lifts the veil), cottage (walks on towards the cottage) or
           \* farm (walks back out)
  then,    \* the walk queued for after the swap: none, cottage or farm
  act,     \* the step just taken
  errand,  \* history: furniture is to be placed and the gardener is not in the cottage yet
  called   \* history: he was asked out to the farm and is not there yet

vars == <<scene, where, live, dark, fading, settle, then, act, errand, called>>

TypeOK ==
  /\ scene \in {"farm", "entering", "inside", "leaving"}
  /\ where \in Buildings \cup {Farm}
  /\ live \subseteq Buildings \cup {Farm}
  /\ dark \in BOOLEAN /\ fading \in BOOLEAN /\ errand \in BOOLEAN /\ called \in BOOLEAN
  /\ settle \in {"none", "lift", "cottage", "farm"}
  /\ then \in {"none", "cottage", "farm"}

Init ==
  /\ scene = "farm" /\ where = Farm /\ live = {Farm}
  /\ dark = FALSE /\ fading = FALSE /\ settle = "none" /\ then = "none" /\ errand = FALSE /\ called = FALSE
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
  /\ UNCHANGED <<then, called>>
  /\ act' = [type |-> "enter", to |-> building]

\* He walks out, or Arrange or a decoration to place takes him out to the farm. Asked for while he is walking in, the
\* walk out waits for the swap. It also calls off a walk to the cottage that has not begun.
Leave ==
  /\ \/ scene = "inside" /\ Fade("leaving", where) /\ UNCHANGED then
     \/ scene = "entering" /\ then # "farm" /\ then' = "farm" /\ UNCHANGED <<scene, where, live, dark, fading, settle>>
     \/ scene = "leaving" /\ then = "cottage" /\ then' = "none" /\ UNCHANGED <<scene, where, live, dark, fading, settle>>
     \/ scene = "farm" /\ settle = "cottage" /\ settle' = "lift" /\ UNCHANGED <<scene, where, live, dark, fading, then>>
  /\ errand' = FALSE
  /\ called' = (scene # "farm")
  /\ act' = [type |-> "leave"]

\* The page takes back what asked him out: Arrange is switched off again, or the decoration is put down, before the
\* walk out has begun. He stays where he is going.
Stay ==
  /\ \/ scene = "entering" /\ then = "farm" /\ then' = "none" /\ UNCHANGED settle
     \/ settle = "farm" /\ settle' = "lift" /\ UNCHANGED then
  /\ called' = FALSE
  /\ UNCHANGED <<scene, where, live, dark, fading, errand>>
  /\ act' = [type |-> "stay"]

\* The page says a piece of furniture is to be placed. It says so again whenever the piece turns, which can be
\* mid-fade. While he is walking into another building, or out of any, the walk to the cottage waits for the swap.
\* In the cottage, or on his way into it, it calls off a walk out that has not begun.
Furnish ==
  LET elsewhere == scene = "inside" /\ where # Cottage
      arriving == scene = "entering" /\ where # Cottage IN
  /\ then' = (IF elsewhere \/ arriving \/ scene = "leaving" THEN "cottage" ELSE "none")
  /\ errand' = ~(scene = "inside" /\ where = Cottage)
  /\ called' = FALSE
  /\ IF elsewhere THEN Fade("leaving", where)
     ELSE IF scene = "farm" THEN Fade("entering", Cottage)
     ELSE settle' = (IF settle = "farm" THEN "lift" ELSE settle) /\ UNCHANGED <<scene, where, live, dark, fading>>
  /\ act' = [type |-> "furnish"]

\* The fade timer fires and the scenes swap behind the veil.
Faded ==
  /\ fading /\ fading' = FALSE
  /\ IF scene = "entering"
       THEN scene' = "inside" /\ live' = (live \ {Farm}) \cup {where} /\ UNCHANGED where
       ELSE scene' = "farm" /\ live' = (live \ {where}) \cup {Farm} /\ where' = Farm
  /\ settle' = (IF then = "none" THEN "lift" ELSE then)
  /\ then' = "none"
  /\ errand' = (errand /\ ~(scene = "entering" /\ where = Cottage))
  /\ called' = (called /\ scene = "entering")
  /\ UNCHANGED dark
  /\ act' = [type |-> "timer"]

\* The short timer fires: the veil lifts, or the queued walk goes on. From the farm that is into the cottage. From the
\* building he has just walked into it is back out, with the cottage still queued if that is where he is going.
Settle ==
  /\ settle # "none"
  /\ UNCHANGED <<errand, called>>
  /\ IF settle = "lift" THEN dark' = FALSE /\ settle' = "none" /\ UNCHANGED <<scene, where, live, fading, then>>
     ELSE IF scene = "farm" THEN Fade("entering", Cottage) /\ UNCHANGED then
     ELSE Fade("leaving", where) /\ then' = (IF settle = "cottage" THEN "cottage" ELSE "none")
  /\ act' = [type |-> "timer"]

Next == Leave \/ Stay \/ Furnish \/ Faded \/ Settle \/ \E building \in Buildings : Enter(building)

Spec == Init /\ [][Next]_vars

OneScene == Cardinality(live) = 1
LiveMatches == live = {IF scene \in {"inside", "leaving"} THEN where ELSE Farm}
VeilCoversFade == fading => dark
QuietIsClear == ~fading /\ settle = "none" => ~dark
OneTimer == fading = (scene \in {"entering", "leaving"}) /\ ~(fading /\ settle # "none")
QueueOnlyBehindFade ==
  /\ then = "cottage" => fading /\ ~(scene = "entering" /\ where = Cottage)
  /\ then = "farm" => scene = "entering"
QueuedWalkNotInCottage == settle = "cottage" => where # Cottage
QueuedWalkOutIsInside == settle = "farm" => scene = "inside"
CalledIsHeeded == called => fading \/ settle = "farm"

SwapIsHidden == [][live' # live => dark]_vars
LeavingGoesToFarm == [][scene = "leaving" => scene' \in {"leaving", "farm"}]_vars
EnteringGoesInside == [][scene = "entering" => scene' = "entering" \/ (scene' = "inside" /\ where' = where)]_vars

\* Timers fire. Nothing is assumed of the owner.
TimersFire == WF_vars(Faded) /\ WF_vars(Settle)

FadeCompletes == TimersFire => (fading ~> ~fading)
EnterArrives == TimersFire => ((scene = "entering") ~> (scene = "inside"))
LeaveReturns == TimersFire => ((scene = "leaving") ~> (scene = "farm"))
QueueSurvivesArrival == TimersFire => ((scene = "entering" /\ then = "cottage") ~> (settle = "cottage" \/ called))
ErrandArrives == TimersFire => (errand ~> ~errand)
CalledReturns == TimersFire => (called ~> ~called)
=============================================================================
