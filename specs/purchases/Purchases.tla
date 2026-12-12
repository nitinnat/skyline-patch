----------------------------- MODULE Purchases -----------------------------
(* Buying a decoration or a piece of furniture: buy_item of                  *)
(* backend/app/farm/service.py and buy_piece of                              *)
(* backend/app/interior/service.py, over own_once and spend of               *)
(* backend/app/farm/purchases.py. The phone names each wish to buy with a    *)
(* request id and may deliver it any number of times: a double tap, or a     *)
(* resend after a lost answer. Each delivery is a database transaction, and  *)
(* deliveries interleave.                                                    *)
EXTENDS Integers, FiniteSets

CONSTANTS
    Requests,    \* the request ids the phone has made, one a wish to buy
    Txs,         \* concurrent deliveries
    Price, StartCoins,
    Once         \* TRUE: the unique index on the request id. FALSE: none, kept to show what it prevents.

VARIABLES
    coins,       \* the garden's committed balance
    owned,       \* how many rows each request has committed
    claim,       \* which delivery holds each request's uncommitted row in the unique index
    gardenLock,  \* which delivery holds the garden row
    tx,          \* each delivery's own state
    act          \* the step just taken

vars == <<coins, owned, claim, gardenLock, tx, act>>

None == "none"
Idle == [pc |-> "idle", request |-> None, coins |-> 0]

Init ==
    /\ coins = StartCoins
    /\ owned = [r \in Requests |-> 0]
    /\ claim = [r \in Requests |-> None]
    /\ gardenLock = None
    /\ tx = [t \in Txs |-> Idle]
    /\ act = [type |-> "init"]

(* own_once: INSERT ... ON CONFLICT DO NOTHING. A request that has committed  *)
(* its row inserts nothing, and the delivery answers with that row. While     *)
(* another delivery of the request holds an uncommitted row, the insert       *)
(* waits. Otherwise the row is inserted, uncommitted.                         *)
Buy(t, r) ==
    /\ tx[t].pc = "idle"
    /\ IF Once /\ owned[r] > 0
       THEN /\ claim' = claim
            /\ tx' = [tx EXCEPT ![t] = [pc |-> "repeated", request |-> r, coins |-> 0]]
       ELSE /\ Once => claim[r] = None
            /\ claim' = IF Once THEN [claim EXCEPT ![r] = t] ELSE claim
            /\ tx' = [tx EXCEPT ![t] = [pc |-> "spend", request |-> r, coins |-> 0]]
    /\ act' = [type |-> "buy", tx |-> t, request |-> r]
    /\ UNCHANGED <<coins, owned, gardenLock>>

(* spend: one UPDATE that lowers the balance only where it covers the price.  *)
(* A balance too low is refused without waiting, and the rollback takes the   *)
(* row back out of the index. Otherwise the statement needs the garden row.   *)
Spend(t) ==
    /\ tx[t].pc = "spend"
    /\ IF coins < Price
       THEN /\ gardenLock' = gardenLock
            /\ claim' = [r \in Requests |-> IF claim[r] = t THEN None ELSE claim[r]]
            /\ tx' = [tx EXCEPT ![t].pc = "refused"]
       ELSE /\ gardenLock = None
            /\ gardenLock' = t
            /\ claim' = claim
            /\ tx' = [tx EXCEPT ![t].pc = "write", ![t].coins = coins - Price]
    /\ act' = [type |-> "spend", tx |-> t]
    /\ UNCHANGED <<coins, owned>>

Commit(t) ==
    /\ tx[t].pc = "write"
    /\ coins' = tx[t].coins
    /\ owned' = [owned EXCEPT ![tx[t].request] = @ + 1]
    /\ claim' = [r \in Requests |-> IF claim[r] = t THEN None ELSE claim[r]]
    /\ gardenLock' = None
    /\ tx' = [tx EXCEPT ![t].pc = "done"]
    /\ act' = [type |-> "commit", tx |-> t]

Finish(t) ==
    /\ tx[t].pc \in {"done", "refused", "repeated"}
    /\ tx' = [tx EXCEPT ![t] = Idle]
    /\ act' = [type |-> "finish", tx |-> t]
    /\ UNCHANGED <<coins, owned, claim, gardenLock>>

Next ==
    \E t \in Txs :
        \/ \E r \in Requests : Buy(t, r)
        \/ Spend(t) \/ Commit(t) \/ Finish(t)

Spec == Init /\ [][Next]_vars

-----------------------------------------------------------------------------
TypeOK ==
    /\ coins \in Int
    /\ owned \in [Requests -> Nat]
    /\ claim \in [Requests -> Txs \cup {None}]
    /\ gardenLock \in Txs \cup {None}
    /\ \A t \in Txs : tx[t].pc \in {"idle", "spend", "write", "done", "refused", "repeated"}

BoughtOnce == \A r \in Requests : owned[r] <= 1
(* However often a request is delivered, its price leaves the balance once.   *)
PaidOnce == coins = StartCoins - Price * Cardinality({r \in Requests : owned[r] > 0})
CoinsNeverNegative == coins >= 0
(* A delivery is only told its request was bought before when it was.         *)
RepeatedMeansOwned == \A t \in Txs : tx[t].pc = "repeated" => owned[tx[t].request] = 1

OwnedForGood == [][\A r \in Requests : owned[r] <= owned'[r]]_vars

(* A delivery that holds its locks goes on to commit. One that waits for the  *)
(* garden row gets it in the end (strong fairness): PostgreSQL queues lock    *)
(* waiters in order. Nothing obliges the phone to deliver anything.           *)
DeliveriesRun == \A t \in Txs : SF_vars(Spend(t)) /\ WF_vars(Commit(t)) /\ WF_vars(Finish(t))

EveryDeliveryEnds == DeliveriesRun => \A t \in Txs : tx[t].pc # "idle" ~> tx[t].pc = "idle"
(* A request whose row is in the index, uncommitted, ends bought or lets the  *)
(* index go, so a later delivery of it never waits for good.                  *)
NoClaimIsKept == DeliveriesRun => \A r \in Requests : claim[r] # None ~> claim[r] = None
=============================================================================
