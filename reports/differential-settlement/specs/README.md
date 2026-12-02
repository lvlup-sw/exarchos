# The design specs of D1 and D2

Date: 2026-12-02. These specs are fixed before the first subject run of D1, as `../D1-D2-record.md` asks.

- One extractor agent on `claude-sonnet-5-5` wrote each proposal (`<item>.proposal.json`). It read only a work
  directory of the ambiguous handoff of corpus 8, its anchor list and its render list. A scan of its transcript
  shows no read of a gold record, a reference or the repository.
- `diverge spec-compile` compiled each proposal (`<item>.json`). The agent compiled each proposal again from the
  structured output of its extractor, and each digest is equal to the digest of the operator run.
- Five extractors needed a second round, because the first proposal named an anchor that does not resolve or a
  wrong type. No proposal needed a third round.

| Item | Digest | Surface | Obligations | Decided | Open | Conflict | Probes |
|---|---|---|---|---|---|---|---|
| `invoice-drawer` | `sha256:46d9b933a544aee2985177c1c75d88a775fc30b1635232fe925e11a375549df0` | 54 | 48 | 39 | 7 | 2 | 97 |
| `invoice-list` | `sha256:cf61f88ecb4ffc8320dd100e651aba22d50854b002b2cf27adc0d5dd866307e7` | 42 | 44 | 38 | 6 | 0 | 76 |
| `invite-dialog` | `sha256:cef155a6c6c588e60f4a46f81910decbc1b22cae975c34e28489975d2650e2f8` | 44 | 44 | 37 | 6 | 1 | 79 |
| `member-table` | `sha256:6027537822f3ae0d4e019746781d432e7048ceb1363178f488cf1bdb6101be77` | 51 | 46 | 39 | 6 | 1 | 88 |
| `day-feed` | `sha256:d238a231128440f50f026bee5e6b4132db143b5ba2288995ac6822cf8f01da9a` | 40 | 50 | 39 | 10 | 1 | 64 |
| `event-popover` | `sha256:139b98a8a18f82a8b2655af25ba274d68f4525f997f86b0f7616bbd9307b3a29` | 21 | 55 | 48 | 6 | 1 | 38 |

No person read a spec. The extractor is a model, so a surface entry that it missed is a fact that no probe reads.
