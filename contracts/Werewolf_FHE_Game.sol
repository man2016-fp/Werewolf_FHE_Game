// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import { FHE, euint32, ebool } from "@fhevm/solidity/lib/FHE.sol";
import { SepoliaConfig } from "@fhevm/solidity/config/ZamaConfig.sol";

contract WerewolfFHEGame is SepoliaConfig {
    enum Role { Villager, Werewolf, Seer, Doctor }
    
    struct Player {
        euint32 encryptedRole;
        bool isAlive;
        uint256 joinedAt;
    }
    
    struct Game {
        uint256 id;
        uint256 phase; // 0 = night, 1 = day
        uint256 phaseEndTime;
        euint32 encryptedVotes;
        euint32 encryptedNightActions;
        bool isActive;
    }
    
    mapping(uint256 => Game) public games;
    mapping(uint256 => mapping(address => Player)) public players;
    mapping(uint256 => address[]) public playerAddresses;
    mapping(uint256 => mapping(address => bool)) public hasVoted;
    
    uint256 public gameCount;
    uint256 public constant PHASE_DURATION = 5 minutes;
    
    event GameCreated(uint256 indexed gameId);
    event PlayerJoined(uint256 indexed gameId, address player);
    event PhaseChanged(uint256 indexed gameId, uint256 newPhase);
    event VoteSubmitted(uint256 indexed gameId, address voter);
    event NightActionSubmitted(uint256 indexed gameId, address actor);
    event PlayerEliminated(uint256 indexed gameId, address player);
    event RoleRevealed(uint256 indexed gameId, address player, uint256 role);
    
    modifier onlyActiveGame(uint256 gameId) {
        require(games[gameId].isActive, "Game not active");
        _;
    }
    
    modifier onlyPlayer(uint256 gameId) {
        require(players[gameId][msg.sender].joinedAt != 0, "Not a player");
        _;
    }
    
    modifier onlyPhase(uint256 gameId, uint256 phase) {
        require(games[gameId].phase == phase, "Wrong game phase");
        _;
    }
    
    function createGame() public {
        gameCount++;
        uint256 newGameId = gameCount;
        
        games[newGameId] = Game({
            id: newGameId,
            phase: 0,
            phaseEndTime: block.timestamp + PHASE_DURATION,
            encryptedVotes: FHE.asEuint32(0),
            encryptedNightActions: FHE.asEuint32(0),
            isActive: true
        });
        
        emit GameCreated(newGameId);
    }
    
    function joinGame(uint256 gameId, euint32 encryptedRole) public onlyActiveGame(gameId) {
        require(players[gameId][msg.sender].joinedAt == 0, "Already joined");
        
        players[gameId][msg.sender] = Player({
            encryptedRole: encryptedRole,
            isAlive: true,
            joinedAt: block.timestamp
        });
        
        playerAddresses[gameId].push(msg.sender);
        emit PlayerJoined(gameId, msg.sender);
    }
    
    function submitNightAction(uint256 gameId, euint32 action) 
        public 
        onlyActiveGame(gameId) 
        onlyPlayer(gameId) 
        onlyPhase(gameId, 0) 
    {
        Game storage game = games[gameId];
        require(block.timestamp < game.phaseEndTime, "Phase ended");
        
        game.encryptedNightActions = FHE.add(game.encryptedNightActions, action);
        emit NightActionSubmitted(gameId, msg.sender);
    }
    
    function submitVote(uint256 gameId, euint32 vote) 
        public 
        onlyActiveGame(gameId) 
        onlyPlayer(gameId) 
        onlyPhase(gameId, 1) 
    {
        Game storage game = games[gameId];
        require(block.timestamp < game.phaseEndTime, "Phase ended");
        require(!hasVoted[gameId][msg.sender], "Already voted");
        
        game.encryptedVotes = FHE.add(game.encryptedVotes, vote);
        hasVoted[gameId][msg.sender] = true;
        emit VoteSubmitted(gameId, msg.sender);
    }
    
    function endPhase(uint256 gameId) public onlyActiveGame(gameId) {
        Game storage game = games[gameId];
        require(block.timestamp >= game.phaseEndTime, "Phase not ended");
        
        if (game.phase == 0) {
            processNightActions(gameId);
        } else {
            processVotes(gameId);
        }
        
        game.phase = (game.phase + 1) % 2;
        game.phaseEndTime = block.timestamp + PHASE_DURATION;
        resetPhaseState(gameId);
        
        emit PhaseChanged(gameId, game.phase);
    }
    
    function processNightActions(uint256 gameId) private {
        bytes32[] memory ciphertexts = new bytes32[](1);
        ciphertexts[0] = FHE.toBytes32(games[gameId].encryptedNightActions);
        
        uint256 reqId = FHE.requestDecryption(ciphertexts, this.handleNightActions.selector);
        requestToGameId[reqId] = gameId;
    }
    
    function processVotes(uint256 gameId) private {
        bytes32[] memory ciphertexts = new bytes32[](1);
        ciphertexts[0] = FHE.toBytes32(games[gameId].encryptedVotes);
        
        uint256 reqId = FHE.requestDecryption(ciphertexts, this.handleVotes.selector);
        requestToGameId[reqId] = gameId;
    }
    
    function handleNightActions(
        uint256 requestId,
        bytes memory cleartexts,
        bytes memory proof
    ) public {
        uint256 gameId = requestToGameId[requestId];
        require(gameId != 0, "Invalid request");
        
        FHE.checkSignatures(requestId, cleartexts, proof);
        uint32 actionResult = abi.decode(cleartexts, (uint32));
        
        address targetPlayer = playerAddresses[gameId][actionResult % playerAddresses[gameId].length];
        players[gameId][targetPlayer].isAlive = false;
        
        emit PlayerEliminated(gameId, targetPlayer);
    }
    
    function handleVotes(
        uint256 requestId,
        bytes memory cleartexts,
        bytes memory proof
    ) public {
        uint256 gameId = requestToGameId[requestId];
        require(gameId != 0, "Invalid request");
        
        FHE.checkSignatures(requestId, cleartexts, proof);
        uint32 voteResult = abi.decode(cleartexts, (uint32));
        
        address eliminatedPlayer = playerAddresses[gameId][voteResult % playerAddresses[gameId].length];
        players[gameId][eliminatedPlayer].isAlive = false;
        
        emit PlayerEliminated(gameId, eliminatedPlayer);
    }
    
    function revealRole(uint256 gameId, address player) public {
        require(!players[gameId][player].isAlive, "Player still alive");
        
        bytes32[] memory ciphertexts = new bytes32[](1);
        ciphertexts[0] = FHE.toBytes32(players[gameId][player].encryptedRole);
        
        uint256 reqId = FHE.requestDecryption(ciphertexts, this.handleRoleReveal.selector);
        requestToGameId[reqId] = gameId;
        requestToPlayer[reqId] = player;
    }
    
    function handleRoleReveal(
        uint256 requestId,
        bytes memory cleartexts,
        bytes memory proof
    ) public {
        uint256 gameId = requestToGameId[requestId];
        address player = requestToPlayer[requestId];
        require(gameId != 0, "Invalid request");
        
        FHE.checkSignatures(requestId, cleartexts, proof);
        uint32 role = abi.decode(cleartexts, (uint32));
        
        emit RoleRevealed(gameId, player, role);
    }
    
    function resetPhaseState(uint256 gameId) private {
        Game storage game = games[gameId];
        
        if (game.phase == 0) {
            game.encryptedNightActions = FHE.asEuint32(0);
        } else {
            game.encryptedVotes = FHE.asEuint32(0);
            for (uint i = 0; i < playerAddresses[gameId].length; i++) {
                hasVoted[gameId][playerAddresses[gameId][i]] = false;
            }
        }
    }
    
    mapping(uint256 => uint256) private requestToGameId;
    mapping(uint256 => address) private requestToPlayer;
}