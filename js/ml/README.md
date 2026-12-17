# Squad brain

A small neural network (11 inputs, 8 hidden neurons) adds its opinion to how good each foe looks, and picks how close a shooter lets melee come. Each general can have their own.

| File | Role |
| --- | --- |
| `squadBrain.js` | The network the battle runs |
| `generals.js` | Which brain leads each side |
| `weights.js` | The newest learned numbers, `null` plays the hand written rules |
| `campaignWeights.js` | The boss brains the campaign is balanced against. Rebalance the stages after changing it |
| `train.mjs` | Offline neuroevolution with the cross entropy method, needs only Node |

```sh
node js/ml/train.mjs
```

A new brain is kept only if it beats the one it started from on battles it never saw.

The `Train squad brains` workflow runs the same steps on GitHub, keeps better weights only if the tests pass, brings its branch and `main` level (which publishes the site) and starts again. Set the repository variable `TRAIN_LOOP` to `off` to stop it.
