# Confidential Werewolf/Mafia Game 🐺🔒

The **Confidential Werewolf/Mafia Game** is an innovative online strategy game where player identities and actions are shielded through Zama's Fully Homomorphic Encryption (FHE) technology. In this game, each player’s role (werewolf, villager, etc.) and their associated actions are encrypted, ensuring an immersive and secure gameplay experience. Utilizing state-of-the-art cryptographic techniques, this platform allows for true anonymity and trust among participants.

## The Challenge of Trust

In traditional online games, especially deception-based ones like Werewolf or Mafia, ensuring player anonymity while maintaining a fair game is a constant challenge. Players often face concerns about identity leaks or unfair advantages based on knowledge of others' roles. Furthermore, the trust that players place in game administrators can be easily undermined by potential biases or errors in managing the game state.

## How FHE Reshapes the Game

By leveraging Zama’s open-source libraries, including **Concrete** and the **zama-fhe SDK**, our game uniquely addresses these dilemmas. Each player's identity is encrypted via FHE, allowing for secure voting and night actions without revealing their roles to others. The only party aware of the players' true identities is the game contract, ensuring that all actions remain confidential and verified without compromising the integrity of the game.

### Key Features

- **FHE-encrypted Player Identities**: Each player's role is fully encrypted, eliminating the risk of identity exposure.
- **Secure Night Actions**: Actions taken during the night phase, like werewolf kills, are conducted on encrypted identities, ensuring that no one knows who is acting until the results are revealed.
- **Homomorphic Voting**: Daytime voting is conducted through homomorphic tallying, allowing results to be computed without ever decrypting individual votes.
- **Dynamic Role Reveal**: Only players who are eliminated will have their identities disclosed, maintaining suspense and intrigue throughout the game.

## Technology Stack

- **Zama SDK**: The core technology behind the confidential aspects of the game, leveraging Fully Homomorphic Encryption for secure computations.
- **Node.js**: For backend server functionality.
- **Hardhat**: A development environment to compile and test Ethereum smart contracts.
- **Solidity**: Smart contract programming language used for the game logic.

## Project Structure

```plaintext
Werewolf_FHE_Game/
├── contracts/
│   └── Werewolf_FHE_Game.sol
├── src/
│   ├── index.js
│   ├── gameLogic.js
│   └── encryption.js
├── test/
│   ├── testGame.js
│   └── testEncryption.js
├── package.json
└── README.md
```

## Installation Instructions

To get started with the **Confidential Werewolf/Mafia Game**, follow these installation steps:

1. **Ensure you have Node.js installed** on your machine. You can download it from the official Node.js website.
2. **Install Hardhat**, if you haven't already, as it is crucial for compiling and testing the smart contracts:
   ```bash
   npm install --save-dev hardhat
   ```
3. **Download this project** without using `git clone` or any URLs.
4. **Navigate to the project directory** in your terminal.
5. Run the following command to install all necessary dependencies, including Zama's FHE libraries:
   ```bash
   npm install
   ```

## Build and Run the Game

Once you have set up the project, compile the smart contracts and run the game:

1. **Compile the contracts**:
   ```bash
   npx hardhat compile
   ```

2. **Run the tests** to ensure everything functions correctly:
   ```bash
   npx hardhat test
   ```

3. To start the game server, use:
   ```bash
   node src/index.js
   ```

   This will initialize the game environment and allow players to join.

### Example of Game Logic

Here is a simplified code snippet showing how player actions are encrypted:

```javascript
const { encryptAction, decryptAction } = require('./encryption');

function playerNightAction(playerId, action) {
    const encryptedAction = encryptAction(playerId, action);
    // Store encrypted action in the game state
    gameState.nightActions.push(encryptedAction);
}

// Later, during the reveal phase
function revealNightActions() {
    gameState.nightActions.forEach(encryptedAction => {
        const action = decryptAction(encryptedAction);
        console.log(`Player action: ${action}`);
    });
}
```

## Acknowledgements

### Powered by Zama

We would like to extend our gratitude to the Zama team for their groundbreaking work in the field of Fully Homomorphic Encryption, along with their open-source tools that empower confidential blockchain applications. Your dedication to pushing the boundaries of cryptography has made this game a reality, providing players with a unique and secure gaming experience.
