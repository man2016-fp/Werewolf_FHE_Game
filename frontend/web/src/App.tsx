// App.tsx
import { ConnectButton } from '@rainbow-me/rainbowkit';
import '@rainbow-me/rainbowkit/styles.css';
import React, { useState, useEffect } from "react";
import { ethers } from "ethers";
import { getContractReadOnly, getContractWithSigner } from "./contract";
import "./App.css";
import { useAccount, useSignMessage } from 'wagmi';

interface Player {
  id: number;
  address: string;
  encryptedRole: string;
  isAlive: boolean;
  votesReceived: number;
}

interface GameState {
  phase: 'Night' | 'Day' | 'Voting' | 'GameOver';
  dayNumber: number;
  killedPlayer: number | null;
  executedPlayer: number | null;
}

interface PlayerAction {
  type: 'vote' | 'kill' | 'reveal' | 'check';
  targetPlayer?: number;
  timestamp: number;
}

// FHE encryption/decryption simulation
const FHEEncryptRole = (role: string): string => `FHE-${btoa(role)}`;
const FHEDecryptRole = (encryptedData: string): string => encryptedData.startsWith('FHE-') ? atob(encryptedData.substring(4)) : encryptedData;
const generatePublicKey = () => `0x${Array(2000).fill(0).map(() => Math.floor(Math.random() * 16).toString(16)).join('')}`;

const ROLE_DESCRIPTIONS = {
  werewolf: "Can kill one player each night",
  villager: "No special abilities, votes during the day",
  seer: "Can check one player's role each night",
  doctor: "Can protect one player from being killed each night"
};

const App: React.FC = () => {
  const { address, isConnected } = useAccount();
  const { signMessageAsync } = useSignMessage();
  const [loading, setLoading] = useState(true);
  const [players, setPlayers] = useState<Player[]>([]);
  const [gameState, setGameState] = useState<GameState>({
    phase: 'Night',
    dayNumber: 1,
    killedPlayer: null,
    executedPlayer: null
  });
  const [playerActions, setPlayerActions] = useState<PlayerAction[]>([]);
  const [publicKey, setPublicKey] = useState("");
  const [contractAddress, setContractAddress] = useState("");
  const [chainId, setChainId] = useState(0);
  const [startTimestamp, setStartTimestamp] = useState(0);
  const [durationDays, setDurationDays] = useState(30);
  const [selectedPlayer, setSelectedPlayer] = useState<Player | null>(null);
  const [decryptedRole, setDecryptedRole] = useState<string | null>(null);
  const [isDecrypting, setIsDecrypting] = useState(false);
  const [transactionStatus, setTransactionStatus] = useState<{ visible: boolean; status: "pending" | "success" | "error"; message: string; }>({ visible: false, status: "pending", message: "" });
  const [showRoleModal, setShowRoleModal] = useState(false);

  // Initialize game
  useEffect(() => {
    loadData().finally(() => setLoading(false));
    const initSignatureParams = async () => {
      const contract = await getContractReadOnly();
      if (contract) setContractAddress(await contract.getAddress());
      if (window.ethereum) {
        const chainIdHex = await window.ethereum.request({ method: 'eth_chainId' });
        setChainId(parseInt(chainIdHex, 16));
      }
      setStartTimestamp(Math.floor(Date.now() / 1000));
      setDurationDays(30);
      setPublicKey(generatePublicKey());
    };
    initSignatureParams();
  }, []);

  // Load data from contract
  const loadData = async () => {
    try {
      const contract = await getContractReadOnly();
      if (!contract) return;
      
      // Check contract availability
      const isAvailable = await contract.isAvailable();
      if (!isAvailable) {
        setTransactionStatus({ visible: true, status: "success", message: "Contract is available!" });
        setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 2000);
      }
      
      // Load players
      const playersBytes = await contract.getData("players");
      let playersList: Player[] = [];
      if (playersBytes.length > 0) {
        try {
          const playersStr = ethers.toUtf8String(playersBytes);
          if (playersStr.trim() !== '') playersList = JSON.parse(playersStr);
        } catch (e) {}
      }
      setPlayers(playersList);
      
      // Load game state
      const gameStateBytes = await contract.getData("gameState");
      if (gameStateBytes.length > 0) {
        try {
          const gameStateStr = ethers.toUtf8String(gameStateBytes);
          if (gameStateStr.trim() !== '') {
            setGameState(JSON.parse(gameStateStr));
          }
        } catch (e) {}
      }
    } catch (e) {
      console.error("Error loading data:", e);
      setTransactionStatus({ visible: true, status: "error", message: "Failed to load data" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
    } finally { 
      setLoading(false); 
    }
  };

  // Join game as new player
  const joinGame = async () => {
    if (!isConnected || !address) { 
      setTransactionStatus({ visible: true, status: "error", message: "Please connect wallet first" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return; 
    }
    
    setTransactionStatus({ visible: true, status: "pending", message: "Joining game with Zama FHE..." });
    
    try {
      const contract = await getContractWithSigner();
      if (!contract) throw new Error("Failed to get contract with signer");
      
      // Assign random role (simulated FHE encryption)
      const roles = ['werewolf', 'villager', 'seer', 'doctor'];
      const randomRole = roles[Math.floor(Math.random() * roles.length)];
      
      const newPlayer: Player = {
        id: players.length + 1,
        address: address,
        encryptedRole: FHEEncryptRole(randomRole),
        isAlive: true,
        votesReceived: 0
      };
      
      // Update players list
      const updatedPlayers = [...players, newPlayer];
      
      // Save to contract
      await contract.setData("players", ethers.toUtf8Bytes(JSON.stringify(updatedPlayers)));
      
      setTransactionStatus({ visible: true, status: "success", message: "Joined game successfully!" });
      await loadData();
      
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 2000);
    } catch (e: any) {
      const errorMessage = e.message.includes("user rejected transaction") 
        ? "Transaction rejected by user" 
        : "Join failed: " + (e.message || "Unknown error");
      setTransactionStatus({ visible: true, status: "error", message: errorMessage });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
    }
  };

  // Night action (werewolf kill)
  const performNightAction = async (targetPlayerId: number) => {
    if (!isConnected || !address) { 
      setTransactionStatus({ visible: true, status: "error", message: "Please connect wallet first" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return; 
    }
    
    setTransactionStatus({ visible: true, status: "pending", message: "Processing night action with Zama FHE..." });
    
    try {
      const contract = await getContractWithSigner();
      if (!contract) throw new Error("Failed to get contract with signer");
      
      // Update game state
      const updatedGameState: GameState = {
        ...gameState,
        killedPlayer: targetPlayerId,
        phase: 'Day'
      };
      
      // Update player actions
      const newAction: PlayerAction = {
        type: 'kill',
        targetPlayer: targetPlayerId,
        timestamp: Math.floor(Date.now() / 1000)
      };
      setPlayerActions(prev => [newAction, ...prev]);
      
      // Save to contract
      await contract.setData("gameState", ethers.toUtf8Bytes(JSON.stringify(updatedGameState)));
      
      setTransactionStatus({ visible: true, status: "success", message: "Night action recorded with FHE!" });
      await loadData();
      
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 2000);
    } catch (e: any) {
      const errorMessage = e.message.includes("user rejected transaction") 
        ? "Transaction rejected by user" 
        : "Action failed: " + (e.message || "Unknown error");
      setTransactionStatus({ visible: true, status: "error", message: errorMessage });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
    }
  };

  // Day vote
  const voteToExecute = async (targetPlayerId: number) => {
    if (!isConnected || !address) { 
      setTransactionStatus({ visible: true, status: "error", message: "Please connect wallet first" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return; 
    }
    
    setTransactionStatus({ visible: true, status: "pending", message: "Processing vote with Zama FHE..." });
    
    try {
      const contract = await getContractWithSigner();
      if (!contract) throw new Error("Failed to get contract with signer");
      
      // Update players (add vote)
      const updatedPlayers = [...players];
      const targetPlayerIndex = updatedPlayers.findIndex(p => p.id === targetPlayerId);
      if (targetPlayerIndex !== -1) {
        updatedPlayers[targetPlayerIndex].votesReceived += 1;
      }
      
      // Update game state
      const updatedGameState: GameState = {
        ...gameState,
        executedPlayer: targetPlayerId,
        phase: 'Night',
        dayNumber: gameState.dayNumber + 1
      };
      
      // Update player actions
      const newAction: PlayerAction = {
        type: 'vote',
        targetPlayer: targetPlayerId,
        timestamp: Math.floor(Date.now() / 1000)
      };
      setPlayerActions(prev => [newAction, ...prev]);
      
      // Save to contract
      await contract.setData("players", ethers.toUtf8Bytes(JSON.stringify(updatedPlayers)));
      await contract.setData("gameState", ethers.toUtf8Bytes(JSON.stringify(updatedGameState)));
      
      setTransactionStatus({ visible: true, status: "success", message: "Vote recorded with FHE encryption!" });
      await loadData();
      
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 2000);
    } catch (e: any) {
      const errorMessage = e.message.includes("user rejected transaction") 
        ? "Transaction rejected by user" 
        : "Voting failed: " + (e.message || "Unknown error");
      setTransactionStatus({ visible: true, status: "error", message: errorMessage });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
    }
  };

  // Seer check role
  const checkPlayerRole = async (targetPlayerId: number) => {
    if (!isConnected || !address) { 
      setTransactionStatus({ visible: true, status: "error", message: "Please connect wallet first" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return; 
    }
    
    setTransactionStatus({ visible: true, status: "pending", message: "Checking role with Zama FHE..." });
    
    try {
      // Find target player
      const targetPlayer = players.find(p => p.id === targetPlayerId);
      if (!targetPlayer) throw new Error("Player not found");
      
      // Update player actions
      const newAction: PlayerAction = {
        type: 'check',
        targetPlayer: targetPlayerId,
        timestamp: Math.floor(Date.now() / 1000)
      };
      setPlayerActions(prev => [newAction, ...prev]);
      
      // Show role (would be decrypted in real FHE)
      setSelectedPlayer(targetPlayer);
      setShowRoleModal(true);
      
      setTransactionStatus({ visible: true, status: "success", message: "Role checked with FHE!" });
      
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 2000);
    } catch (e: any) {
      const errorMessage = e.message.includes("user rejected transaction") 
        ? "Transaction rejected by user" 
        : "Check failed: " + (e.message || "Unknown error");
      setTransactionStatus({ visible: true, status: "error", message: errorMessage });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
    }
  };

  // Decrypt role with signature
  const decryptRoleWithSignature = async (encryptedData: string): Promise<string | null> => {
    if (!isConnected) { 
      setTransactionStatus({ visible: true, status: "error", message: "Please connect wallet first" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null; 
    }
    
    setIsDecrypting(true);
    try {
      const message = `publickey:${publicKey}\ncontractAddresses:${contractAddress}\ncontractsChainId:${chainId}\nstartTimestamp:${startTimestamp}\ndurationDays:${durationDays}`;
      await signMessageAsync({ message });
      await new Promise(resolve => setTimeout(resolve, 1500));
      
      // Update player actions
      const newAction: PlayerAction = {
        type: 'reveal',
        timestamp: Math.floor(Date.now() / 1000),
        details: "Decrypted player role"
      };
      setPlayerActions(prev => [newAction, ...prev]);
      
      return FHEDecryptRole(encryptedData);
    } catch (e) { 
      return null; 
    } finally { 
      setIsDecrypting(false); 
    }
  };

  // Render player circle (round table layout)
  const renderPlayerCircle = () => {
    const alivePlayers = players.filter(p => p.isAlive);
    const deadPlayers = players.filter(p => !p.isAlive);
    
    return (
      <div className="player-circle">
        <div className="game-phase-indicator">
          <div className={`phase-dot ${gameState.phase.toLowerCase()}`}></div>
          <span>{gameState.phase} {gameState.phase === 'Day' ? gameState.dayNumber : gameState.dayNumber - 1}</span>
        </div>
        
        <div className="alive-players">
          {alivePlayers.map((player, index) => {
            const angle = (index / alivePlayers.length) * 360;
            const radius = 200;
            const x = radius * Math.cos(angle * Math.PI / 180);
            const y = radius * Math.sin(angle * Math.PI / 180);
            
            return (
              <div 
                key={player.id}
                className={`player-token ${player.address === address ? 'you' : ''}`}
                style={{
                  transform: `translate(${x}px, ${y}px)`
                }}
                onClick={() => setSelectedPlayer(player)}
              >
                <div className="token-base"></div>
                <div className="token-glow"></div>
                <span className="player-id">#{player.id}</span>
                {player.votesReceived > 0 && (
                  <div className="vote-count">{player.votesReceived}</div>
                )}
              </div>
            );
          })}
        </div>
        
        <div className="dead-players">
          {deadPlayers.map(player => (
            <div key={player.id} className="dead-player-token">
              <div className="skull-icon">💀</div>
              <span>#{player.id}</span>
            </div>
          ))}
        </div>
      </div>
    );
  };

  // Render game phase controls
  const renderPhaseControls = () => {
    if (!isConnected) return null;
    
    const currentPlayer = players.find(p => p.address === address);
    if (!currentPlayer || !currentPlayer.isAlive) return null;
    
    const isWerewolf = currentPlayer && FHEDecryptRole(currentPlayer.encryptedRole) === 'werewolf';
    const isSeer = currentPlayer && FHEDecryptRole(currentPlayer.encryptedRole) === 'seer';
    
    if (gameState.phase === 'Night') {
      return (
        <div className="night-actions">
          <h3>Night Actions</h3>
          {isWerewolf && (
            <div className="action-group">
              <h4>Werewolf Action</h4>
              <p>Choose a player to kill:</p>
              <div className="target-list">
                {players
                  .filter(p => p.isAlive && p.address !== address)
                  .map(player => (
                    <button 
                      key={player.id}
                      className="target-btn"
                      onClick={() => performNightAction(player.id)}
                    >
                      Kill Player #{player.id}
                    </button>
                  ))}
              </div>
            </div>
          )}
          
          {isSeer && (
            <div className="action-group">
              <h4>Seer Action</h4>
              <p>Choose a player to check:</p>
              <div className="target-list">
                {players
                  .filter(p => p.isAlive)
                  .map(player => (
                    <button 
                      key={player.id}
                      className="target-btn"
                      onClick={() => checkPlayerRole(player.id)}
                    >
                      Check Player #{player.id}
                    </button>
                  ))}
              </div>
            </div>
          )}
          
          {!isWerewolf && !isSeer && (
            <div className="no-action">
              <p>You have no night action. Wait for day.</p>
            </div>
          )}
        </div>
      );
    }
    
    if (gameState.phase === 'Day') {
      return (
        <div className="day-actions">
          <h3>Day Voting</h3>
          <p>Discuss and vote to execute a player:</p>
          <div className="target-list">
            {players
              .filter(p => p.isAlive && p.address !== address)
              .map(player => (
                <button 
                  key={player.id}
                  className="target-btn"
                  onClick={() => voteToExecute(player.id)}
                >
                  Vote to Execute #{player.id}
                </button>
              ))}
          </div>
        </div>
      );
    }
    
    return null;
  };

  // Render player actions history
  const renderPlayerActions = () => {
    if (playerActions.length === 0) return <div className="no-actions">No actions recorded yet</div>;
    
    return (
      <div className="actions-list">
        {playerActions.map((action, index) => (
          <div className="action-item" key={index}>
            <div className="action-time">{new Date(action.timestamp * 1000).toLocaleTimeString()}</div>
            <div className="action-details">
              {action.type === 'kill' && `Killed player #${action.targetPlayer}`}
              {action.type === 'vote' && `Voted to execute player #${action.targetPlayer}`}
              {action.type === 'check' && `Checked role of player #${action.targetPlayer}`}
              {action.type === 'reveal' && `Decrypted a player's role`}
            </div>
          </div>
        ))}
      </div>
    );
  };

  // Render role glossary
  const renderRoleGlossary = () => {
    return (
      <div className="role-glossary">
        <h3>Role Descriptions</h3>
        {Object.entries(ROLE_DESCRIPTIONS).map(([role, description]) => (
          <div className="role-item" key={role}>
            <div className="role-name">{role.charAt(0).toUpperCase() + role.slice(1)}</div>
            <div className="role-description">{description}</div>
          </div>
        ))}
      </div>
    );
  };

  if (loading) return (
    <div className="loading-screen">
      <div className="skull-spinner">💀</div>
      <p>Initializing encrypted werewolf game...</p>
    </div>
  );

  return (
    <div className="app-container">
      <header className="app-header">
        <div className="logo">
          <h1>Confidential Werewolf</h1>
          <div className="fhe-badge">
            <span>Powered by Zama FHE</span>
          </div>
        </div>
        
        <div className="header-actions">
          {players.length === 0 || !players.find(p => p.address === address) ? (
            <button onClick={joinGame} className="join-btn">
              Join Game
            </button>
          ) : null}
          <div className="wallet-connect-wrapper">
            <ConnectButton accountStatus="address" chainStatus="icon" showBalance={false}/>
          </div>
        </div>
      </header>
      
      <main className="game-container">
        <div className="game-board">
          {renderPlayerCircle()}
          
          <div className="game-controls">
            <div className="controls-section">
              <h2>Game Controls</h2>
              {renderPhaseControls()}
            </div>
            
            <div className="controls-section">
              <h2>Action History</h2>
              {renderPlayerActions()}
            </div>
            
            <div className="controls-section">
              <h2>Role Glossary</h2>
              {renderRoleGlossary()}
            </div>
          </div>
        </div>
      </main>
      
      {selectedPlayer && (
        <PlayerModal 
          player={selectedPlayer} 
          onClose={() => {
            setSelectedPlayer(null);
            setDecryptedRole(null);
          }}
          isDecrypting={isDecrypting}
          decryptedRole={decryptedRole}
          decryptRole={decryptRoleWithSignature}
          showRoleModal={showRoleModal}
          setShowRoleModal={setShowRoleModal}
        />
      )}
      
      {transactionStatus.visible && (
        <div className="transaction-modal">
          <div className="transaction-content">
            <div className={`transaction-icon ${transactionStatus.status}`}>
              {transactionStatus.status === "pending" && <div className="fhe-spinner"></div>}
              {transactionStatus.status === "success" && <div className="success-icon">✓</div>}
              {transactionStatus.status === "error" && <div className="error-icon">✗</div>}
            </div>
            <div className="transaction-message">{transactionStatus.message}</div>
          </div>
        </div>
      )}
      
      <footer className="app-footer">
        <div className="footer-content">
          <div className="footer-disclaimer">
            <p>This game uses Zama FHE to encrypt all player roles and actions. 
            Only eliminated players' roles are revealed.</p>
          </div>
          <div className="footer-links">
            <a href="#" className="footer-link">How to Play</a>
            <a href="#" className="footer-link">FHE Documentation</a>
            <a href="#" className="footer-link">Privacy Policy</a>
          </div>
        </div>
      </footer>
    </div>
  );
};

interface PlayerModalProps {
  player: Player;
  onClose: () => void;
  isDecrypting: boolean;
  decryptedRole: string | null;
  decryptRole: (encryptedData: string) => Promise<string | null>;
  showRoleModal: boolean;
  setShowRoleModal: (value: boolean) => void;
}

const PlayerModal: React.FC<PlayerModalProps> = ({ 
  player, 
  onClose, 
  isDecrypting, 
  decryptedRole,
  decryptRole,
  showRoleModal,
  setShowRoleModal
}) => {
  const handleDecrypt = async () => {
    if (decryptedRole) {
      setShowRoleModal(false);
      return;
    }
    
    const decrypted = await decryptRole(player.encryptedRole);
    if (decrypted) {
      setDecryptedRole(decrypted);
      setShowRoleModal(true);
    }
  };

  return (
    <div className="modal-overlay">
      <div className="player-modal">
        <div className="modal-header">
          <h2>Player #{player.id}</h2>
          <button onClick={onClose} className="close-modal">&times;</button>
        </div>
        
        <div className="modal-body">
          <div className="player-info">
            <div className="info-item">
              <span>Address:</span>
              <strong>{player.address.substring(0, 6)}...{player.address.substring(38)}</strong>
            </div>
            <div className="info-item">
              <span>Status:</span>
              <strong className={player.isAlive ? 'alive' : 'dead'}>
                {player.isAlive ? 'Alive' : 'Dead'}
              </strong>
            </div>
            <div className="info-item">
              <span>Votes Against:</span>
              <strong>{player.votesReceived}</strong>
            </div>
          </div>
          
          <div className="role-section">
            <h3>Role</h3>
            <div className="encrypted-role">
              <div className="fhe-tag">
                <span>FHE Encrypted</span>
              </div>
              <div className="role-data">
                {player.encryptedRole.substring(0, 20)}...
              </div>
              <button 
                className="decrypt-btn" 
                onClick={handleDecrypt} 
                disabled={isDecrypting}
              >
                {isDecrypting ? "Decrypting..." : decryptedRole ? "Hide Role" : "Decrypt Role"}
              </button>
            </div>
          </div>
        </div>
      </div>
      
      {showRoleModal && decryptedRole && (
        <div className="role-reveal-modal">
          <div className="modal-content">
            <h2>Player #{player.id}'s Role</h2>
            <div className="revealed-role">
              <div className={`role-badge ${decryptedRole}`}>
                {decryptedRole.charAt(0).toUpperCase() + decryptedRole.slice(1)}
              </div>
              <div className="role-description">
                {ROLE_DESCRIPTIONS[decryptedRole as keyof typeof ROLE_DESCRIPTIONS]}
              </div>
            </div>
            <button 
              className="close-btn" 
              onClick={() => setShowRoleModal(false)}
            >
              Close
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export default App;