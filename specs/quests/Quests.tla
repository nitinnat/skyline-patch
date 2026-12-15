------------------------------- MODULE Quests -------------------------------
(* The life of a quest row of backend/app/quests and the coins it pays, with *)
(* the shop of backend/app/farm that spends them. Answering and buying are   *)
(* database transactions that can interleave:                                *)
(* each takes row locks, writes, and commits. An answer can be undone the    *)
(* same day: the quest opens again and keeps what it paid.                   *)
EXTENDS Integers, FiniteSets

CONSTANTS
    Slots,       \* what a quest can be about: a kind and a pot. One row a slot a day.
    Moves,       \* the slots whose quests follow the forecast (Protect, Bring back out)
    MaxDay,
    Txs,         \* concurrent requests
    Reward, Price, StartCoins,
    RowLocks,    \* TRUE: PostgreSQL's row locks. FALSE: no locks, kept to show what they prevent.
    Undos        \* TRUE: an answer can be undone. FALSE leaves undo out, which keeps the two-slot race small.

ASSUME Moves \subseteq Slots

VARIABLES
    today,
    status,      \* each row: none (not asked yet), open, done or expired
    paid,        \* how many times each row has paid its reward, which an undo leaves
    coins,       \* the garden's committed balance
    bought,      \* how many purchases have committed
    questLock,   \* which request holds each quest row
    gardenLock,  \* which request holds the garden row
    tx,          \* each request's own state
    act          \* the step just taken

vars == <<today, status, paid, coins, bought, questLock, gardenLock, tx, act>>

None == "none"
Days == 1..MaxDay
Rows == Slots \X Days
Idle == [pc |-> "idle", op |-> None, row |-> None, coins |-> 0, earns |-> 0]

Init ==
    /\ today = 1
    /\ status = [r \in Rows |-> "none"]
    /\ paid = [r \in Rows |-> 0]
    /\ coins = StartCoins
    /\ bought = 0
    /\ questLock = [r \in Rows |-> None]
    /\ gardenLock = None
    /\ tx = [t \in Txs |-> Idle]
    /\ act = [type |-> "init"]

Free(lock) == RowLocks => lock = None
Take(lock, t) == IF RowLocks THEN t ELSE lock

(* sync_quests, with the rules abstracted to `asked`: the slots they ask for  *)
(* today. Rows of earlier days expire. A Moves quest is withdrawn when it is  *)
(* no longer asked for and reopened when it is asked for again. A slot asked  *)
(* for the first time today gets its row.                                     *)
Synced(asked, r) ==
    LET s == r[1]
        d == r[2]
    IN  IF status[r] = "open" /\ d < today THEN "expired"
        ELSE IF d # today THEN status[r]
        ELSE IF status[r] = "none" /\ s \in asked THEN "open"
        ELSE IF s \in Moves /\ status[r] = "open" /\ s \notin asked THEN "expired"
        ELSE IF s \in Moves /\ status[r] = "expired" /\ s \in asked THEN "open"
        ELSE status[r]

Sync(asked) ==
    /\ \A r \in Rows : questLock[r] = None
    /\ status' = [r \in Rows |-> Synced(asked, r)]
    /\ act' = [type |-> "sync", asked |-> asked]
    /\ UNCHANGED <<today, paid, coins, bought, questLock, gardenLock, tx>>

NextDay ==
    /\ today < MaxDay
    /\ today' = today + 1
    /\ act' = [type |-> "next_day"]
    /\ UNCHANGED <<status, paid, coins, bought, questLock, gardenLock, tx>>

(* complete_quest: the quest row is locked and read. A closed quest is        *)
(* refused. An open one is closed and paid by a second statement, which       *)
(* locks the garden row. A quest that has paid, which an undo reopened,       *)
(* earns nothing: the same statement adds no coins.                           *)
Answer(t, r) ==
    /\ tx[t].pc = "idle"
    /\ status[r] # "none"
    /\ Free(questLock[r])
    /\ IF status[r] = "open"
       THEN /\ questLock' = [questLock EXCEPT ![r] = Take(@, t)]
            /\ tx' = [tx EXCEPT ![t] = [Idle EXCEPT !.pc = "pay", !.op = "answer", !.row = r,
                                                    !.earns = IF paid[r] = 0 THEN 1 ELSE 0]]
       ELSE /\ questLock' = questLock
            /\ tx' = [tx EXCEPT ![t] = [Idle EXCEPT !.pc = "refused", !.op = "answer", !.row = r]]
    /\ act' = [type |-> "answer", tx |-> t, slot |-> r[1], day |-> r[2]]
    /\ UNCHANGED <<today, status, paid, coins, bought, gardenLock>>

Pay(t) ==
    /\ tx[t].pc = "pay"
    /\ Free(gardenLock)
    /\ gardenLock' = Take(gardenLock, t)
    /\ tx' = [tx EXCEPT ![t].pc = "write", ![t].coins = coins + Reward * tx[t].earns]
    /\ act' = [type |-> "pay", tx |-> t]
    /\ UNCHANGED <<today, status, paid, coins, bought, questLock>>

AnswerCommit(t) ==
    /\ tx[t].pc = "write" /\ tx[t].op = "answer"
    /\ status' = [status EXCEPT ![tx[t].row] = "done"]
    /\ paid' = [paid EXCEPT ![tx[t].row] = @ + tx[t].earns]
    /\ coins' = tx[t].coins
    /\ questLock' = [r \in Rows |-> IF questLock[r] = t THEN None ELSE questLock[r]]
    /\ gardenLock' = IF gardenLock = t THEN None ELSE gardenLock
    /\ tx' = [tx EXCEPT ![t].pc = "done"]
    /\ act' = [type |-> "commit", tx |-> t]
    /\ UNCHANGED <<today, bought>>

(* undo_answers: the quest row is locked and read. Only a done quest of       *)
(* today is reopened; any other is refused. The commit opens it again and     *)
(* touches neither the coins nor what the row has paid.                       *)
Undo(t, r) ==
    /\ Undos
    /\ tx[t].pc = "idle"
    /\ status[r] # "none"
    /\ Free(questLock[r])
    /\ IF status[r] = "done" /\ r[2] = today
       THEN /\ questLock' = [questLock EXCEPT ![r] = Take(@, t)]
            /\ tx' = [tx EXCEPT ![t] = [Idle EXCEPT !.pc = "write", !.op = "undo", !.row = r]]
       ELSE /\ questLock' = questLock
            /\ tx' = [tx EXCEPT ![t] = [Idle EXCEPT !.pc = "refused", !.op = "undo", !.row = r]]
    /\ act' = [type |-> "undo", tx |-> t, slot |-> r[1], day |-> r[2]]
    /\ UNCHANGED <<today, status, paid, coins, bought, gardenLock>>

UndoCommit(t) ==
    /\ tx[t].pc = "write" /\ tx[t].op = "undo"
    /\ status' = [status EXCEPT ![tx[t].row] = "open"]
    /\ questLock' = [r \in Rows |-> IF questLock[r] = t THEN None ELSE questLock[r]]
    /\ tx' = [tx EXCEPT ![t].pc = "done"]
    /\ act' = [type |-> "commit", tx |-> t]
    /\ UNCHANGED <<today, paid, coins, bought, gardenLock>>

(* buy_item: one UPDATE that lowers the balance only where it covers the      *)
(* price. A balance too low is refused without waiting. Otherwise the         *)
(* statement needs the garden row, and checks the balance it finds there.     *)
Buy(t) ==
    /\ tx[t].pc = "idle"
    /\ IF coins < Price
       THEN /\ gardenLock' = gardenLock
            /\ tx' = [tx EXCEPT ![t] = [Idle EXCEPT !.pc = "refused", !.op = "buy"]]
       ELSE /\ Free(gardenLock)
            /\ gardenLock' = Take(gardenLock, t)
            /\ tx' = [tx EXCEPT ![t] = [Idle EXCEPT !.pc = "write", !.op = "buy", !.coins = coins - Price]]
    /\ act' = [type |-> "buy", tx |-> t]
    /\ UNCHANGED <<today, status, paid, coins, bought, questLock>>

BuyCommit(t) ==
    /\ tx[t].pc = "write" /\ tx[t].op = "buy"
    /\ coins' = tx[t].coins
    /\ bought' = bought + 1
    /\ gardenLock' = IF gardenLock = t THEN None ELSE gardenLock
    /\ tx' = [tx EXCEPT ![t].pc = "done"]
    /\ act' = [type |-> "commit", tx |-> t]
    /\ UNCHANGED <<today, status, paid, questLock>>

Finish(t) ==
    /\ tx[t].pc \in {"done", "refused"}
    /\ tx' = [tx EXCEPT ![t] = Idle]
    /\ act' = [type |-> "finish", tx |-> t]
    /\ UNCHANGED <<today, status, paid, coins, bought, questLock, gardenLock>>

Next ==
    \/ \E asked \in SUBSET Slots : Sync(asked)
    \/ NextDay
    \/ \E t \in Txs :
        \/ \E r \in Rows : Answer(t, r)
        \/ Pay(t) \/ AnswerCommit(t)
        \/ \E r \in Rows : Undo(t, r)
        \/ UndoCommit(t)
        \/ Buy(t) \/ BuyCommit(t)
        \/ Finish(t)

Spec == Init /\ [][Next]_vars

-----------------------------------------------------------------------------
RECURSIVE Sum(_, _)
Sum(f, S) == IF S = {} THEN 0 ELSE LET x == CHOOSE x \in S : TRUE IN f[x] + Sum(f, S \ {x})

TypeOK ==
    /\ today \in Days
    /\ status \in [Rows -> {"none", "open", "done", "expired"}]
    /\ paid \in [Rows -> Nat]
    /\ coins \in Int
    /\ bought \in Nat
    /\ questLock \in [Rows -> Txs \cup {None}]
    /\ gardenLock \in Txs \cup {None}
    /\ \A t \in Txs : tx[t].pc \in {"idle", "pay", "write", "done", "refused"}

PaidAtMostOnce == \A r \in Rows : paid[r] <= 1
DoneHasPaid == \A r \in Rows : status[r] = "done" => paid[r] = 1
CoinsNeverNegative == coins >= 0
(* Every coin is accounted for: nothing is spent that was not earned.         *)
NoOverspend == coins = StartCoins + Reward * Sum(paid, Rows) - Price * bought
NoQuestAhead == \A r \in Rows : r[2] > today => status[r] = "none"

(* A done quest stays done unless an undo that holds its row reopens it.      *)
DoneReopensOnlyByUndo ==
    [][\A r \in Rows : status[r] = "done" /\ status'[r] # "done" =>
        /\ status'[r] = "open"
        /\ \E t \in Txs : tx[t].pc = "write" /\ tx[t].op = "undo" /\ tx[t].row = r]_vars
(* A row pays only as an answer closes it, and nothing takes the pay back:    *)
(* the coins only ever fall by a purchase.                                    *)
PaidOnlyByAnswering == [][\A r \in Rows : paid'[r] > paid[r] => status'[r] = "done" /\ status[r] # "done"]_vars
PaidIsKept == [][\A r \in Rows : paid'[r] >= paid[r]]_vars
CoinsFallOnlyByBuying == [][coins' < coins => bought' > bought]_vars
PastDaysStayClosed ==
    [][\A r \in Rows : r[2] < today /\ status[r] = "expired" => status'[r] = "expired"]_vars

(* Days pass, and the app syncs again after each one: it does so on every     *)
(* request that reads Today, so this assumes the app is opened again.         *)
DaysPass == WF_vars(NextDay) /\ WF_vars(\E asked \in SUBSET Slots : Sync(asked))
(* A request that holds its locks goes on to commit. One that waits for the   *)
(* garden row gets it in the end (strong fairness): PostgreSQL queues lock    *)
(* waiters in order. Nothing obliges anyone to answer or to buy.              *)
RequestsRun ==
    \A t \in Txs :
        /\ SF_vars(Pay(t))
        /\ WF_vars(AnswerCommit(t)) /\ WF_vars(UndoCommit(t)) /\ WF_vars(BuyCommit(t)) /\ WF_vars(Finish(t))

(* The last day never ends in the model, so its quests are left out.          *)
EveryQuestCloses ==
    DaysPass /\ RequestsRun =>
        \A r \in Rows : r[2] < MaxDay =>
            /\ status[r] = "open" ~> status[r] \in {"done", "expired"}
            /\ <>[](status[r] # "open")
EveryRequestEnds == RequestsRun => \A t \in Txs : tx[t].pc # "idle" ~> tx[t].pc = "idle"
=============================================================================
