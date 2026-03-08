import {
  Entity, PrimaryGeneratedColumn, Column,
  ManyToOne, JoinColumn, CreateDateColumn,
} from 'typeorm';
import { User } from '../../auth/entities/user.entity';

@Entity('device_keys')
export class DeviceKey {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @ManyToOne(() => User, (user) => user.deviceKeys, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user: User;

  @Column({ name: 'user_id' })
  userId: string;

  @Column({ name: 'device_id', length: 100 })
  deviceId: string;

  @Column({ name: 'public_key_spki', type: 'text' })
  publicKeySpki: string;

  @Column({ name: 'key_fingerprint', length: 64 })
  keyFingerprint: string;

  // PIN-encrypted private key blob — server không thể decrypt
  // format: base64(iv + ciphertext) encrypted bằng PIN của user
  @Column({ name: 'encrypted_private_key_blob', type: 'text', nullable: true })
  encryptedPrivateKeyBlob: string | null;

  @Column({ name: 'is_active', default: true })
  isActive: boolean;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;
}