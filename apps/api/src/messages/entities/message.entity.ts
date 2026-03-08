// ── message.entity.ts ────────────────────────────────────────
import {
  Entity, PrimaryGeneratedColumn, Column,
  ManyToOne, JoinColumn, CreateDateColumn, Index,
} from 'typeorm';
import { User } from '../../auth/entities/user.entity';

export enum MessageType { TEXT = 'text', IMAGE = 'image', FILE = 'file', AUDIO = 'audio' }
export enum MessageStatus { SENT = 'sent', DELIVERED = 'delivered', READ = 'read' }

@Entity('messages')
@Index(['conversationId', 'createdAt'])
export class Message {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'conversation_id' })
  @Index()
  conversationId: string;

  @ManyToOne(() => User)
  @JoinColumn({ name: 'sender_id' })
  sender: User;

  @Column({ name: 'sender_id' })
  senderId: string;

  // ⚠ ALWAYS ciphertext — server never stores plaintext
  @Column({ type: 'text', nullable: true })
  body: string;

  @Column({ length: 32 })
  iv: string;  // Base64 AES-GCM IV (12 bytes)

  @Column({ name: 'message_type', type: 'enum', enum: MessageType, default: MessageType.TEXT })
  messageType: MessageType;

  @Column({ type: 'enum', enum: MessageStatus, default: MessageStatus.SENT })
  status: MessageStatus;

  @Column({ name: 'reply_to', nullable: true })
  replyTo: string;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @Column({ name: 'deleted_at', nullable: true })
  deletedAt: Date;
}
