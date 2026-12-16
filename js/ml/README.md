# Squad brain

A small neural network (11 inputs, 8 hidden neurons) adds its opinion to how good each foe looks, and picks how close a shooter lets melee come. Each general can have their own.

| File | Role |
| --- | --- |
| `squadBrain.js` | The network the battle runs |
| `generals.js` | Which brain leads each side |
| `weights.js` | The learned numbers, `null` plays the hand written rules |
| `train.mjs` | Offline neuroevolution with the cross entropy method, needs only Node |

```sh
node js/ml/train.mjs
```

A new brain is kept only if it beats the one it started from on battles it never saw.
