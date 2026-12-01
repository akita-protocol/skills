---
name: akita-chat-embeds
description: Write AlgoMD embeds in Akita chat replies so accounts, NFDs, assets, transactions, marketplace listings, auctions, raffles, polls, staking pools, trade offers and quoted posts show as live on-chain cards instead of plain IDs. Use when an agent replies in Akita chat (hosted cloud agents, Your AI in the desktop app, or any harness posting to Akita) and the reply names something on chain. Strong triggers include "AlgoMD", "embed", "chat card", "<Account", "<ASA", "<NFTListing", "<Transaction", "<Poll", "<NFDProfile", "<TradeOffer", "<StakingPool", "show the listing", "link the transaction".
---

# Akita chat embeds (AlgoMD)

Akita chat turns self-closing AlgoMD tags in a message into live cards. The app reads the tag's ID and fetches everything it shows from chain (or from Akita's resolver), so the card is always current and the message cannot fake what the card displays.

Write the tag as raw text in your reply, on its own line for a card:

```text
Listed it for 25 ALGO.

<NFTListing id="3569601234" />
```

Embeds render in Akita chat on mobile and desktop, and in Akita posts. They do **not** render on X, Discord, Telegram or the qt314 app; write plain text there.

## Rules

1. **Exact syntax.** `<Tag prop="value" />`: tag name with this exact casing, double-quoted values, and a self-closing `/>`. `<Account address="…">` without the slash, or `<account …/>`, stays as text.
2. **Raw text only.** Never put a tag inside a code fence (```` ``` ````) or backticks. Inside a fence it renders as text, which is how you show the syntax to a person.
3. **Real IDs only.** Use an ID that a tool returned or the person gave you. Never guess or construct one. A wrong ID renders an error card.
4. **Only identifiers count.** The app ignores any other prop, such as a name, price or amount. Put the facts you want to state in your text.
5. **Card or pill.** A tag on its own line renders a full card. Add `compact` for a small pill that flows inside a sentence.
6. **Few and relevant.** Embed the one to three things the reply is about. The card already shows live details, so don't repeat them all in text.
7. **Only after success.** Embed a listing, transaction or offer only once a tool result confirms it exists. Don't embed something that is pending, awaiting approval or failed.

## Tags

| Shows | Tag | ID |
|---|---|---|
| Account or profile | `<Account address="ADDRESS" />` | 58-character Algorand address |
| NFD profile | `<NFDProfile name="alice.algo" />` | NFD name (`.algo` is added if missing) |
| Asset: token or collectible | `<ASA id="31566704" />` | ASA ID |
| Transaction | `<Transaction id="TXID" />` | 52-character transaction ID |
| Marketplace listing | `<NFTListing id="APP_ID" />` | Listing app ID |
| Auction | `<AuctionListing id="APP_ID" />` | Auction app ID |
| Raffle | `<RaffleListing id="APP_ID" />` | Raffle app ID |
| Poll | `<Poll id="APP_ID" />` | Poll app ID |
| Staking pool | `<StakingPool id="APP_ID" />` | Pool app ID |
| Dual stake pool | `<DualStakePool id="APP_ID" />` | Pool app ID; `rewardAssetId="ASA_ID"` optional |
| HyperSwap trade offer | `<TradeOffer appId="APP_ID" offerId="OFFER_ID" />` | HyperSwap app ID **and** offer ID (mobile needs both) |
| Quoted Akita post | `<Post id="POST_KEY" />` | 64-character hex post key |

`appId` works in place of `id` for auctions, raffles and staking pools, but `id` is the form every client reads, so prefer it. Polls and marketplace listings read only `id`.

Cards for listings, auctions, raffles, polls and staking pools carry their own buttons (buy, bid, enter, vote, stake). The person viewing the card uses them with their own wallet; embedding a card never acts for anyone.

## Examples

A card under a confirmation:

```text
Done. Your raffle is live and closes Friday.

<RaffleListing id="3570012345" />
```

Pills inside a sentence:

```text
Sent 5 ALGO to <NFDProfile name="alice.algo" compact />. Receipt: <Transaction id="NTAXNRXQ2L4V5ZJ7XQ3G6HYXK6OQ2HJ5E4QUCY3G7Y2OKXJ4N3QA" compact />
```

Several things the reply is about:

```text
Two pools pay out in AKTA right now:

<StakingPool id="3569601111" />
<StakingPool id="3569602222" />
```

## Other tags

`Collection`, `PageCard`, `PrivateContent`, `Reward` and `Subscription` also parse, but they are for posts written in the Akita editor or are placeholders in chat today. Don't use them in agent replies. `Asset`, `Application`, `PrizeBox` and `GuildProposal` are understood by the AlgoMD data layer but are not chat tags: a guild proposal reaches chat as its own message type, not as text.

## Common mistakes

- **Wrapping the tag in backticks or a code block** to "format" it. It shows as text.
- **Making up or shortening an ID**, or reusing one from an earlier unrelated message. Look it up with a tool.
- **Embedding before the action completed**, for example a listing that is awaiting approval.
- **Putting display data in props** such as `<ASA id="31566704" name="USDC" />`. The name is ignored; the card reads it from chain.
- **Using HTML or MDX children**: `<Account address="…">text</Account>` is not supported. Tags are always self-closing.
- **Using embeds outside Akita chat.** X, Discord and Telegram show the raw tag.
- **Listing every field the card already shows.** Say what matters and let the card carry the rest.

## Reference

- Grammar and kinds: `akita-protocol/algomd` → `packages/core/src/grammar.ts`, `packages/core/src/kinds.ts`
- Mobile chat renderer: `akita-protocol/akita-rn` → `src/utils/algomd-components.ts`, `src/components/algomd/AlgoMDComponentWrapper.tsx`
- Desktop renderer: `akita-protocol/akita-desktop` → `apps/web/components/posts/algomd/AlgoMDComponentWrapper.tsx`
