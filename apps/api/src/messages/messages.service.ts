// ── messages.service.ts ──────────────────────────────────────
import { Injectable } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { Repository } from "typeorm";
import { Message, MessageStatus } from "./entities/message.entity";

@Injectable()
export class MessagesService {
  constructor(
    @InjectRepository(Message)
    private messageRepo: Repository<Message>,
  ) {}

  async saveMessage(data: {
    conversationId: string;
    senderId: string;
    body: string; // ciphertext
    iv: string;
    messageType?: any;
  }): Promise<Message> {
    const msg = this.messageRepo.create(data);
    return this.messageRepo.save(msg);
  }

  async getMessages(conversationId: string, cursor?: string, limit?: number) {
    const take = Math.min(Number(limit) || 50, 100); // convert sang number

    const qb = this.messageRepo
      .createQueryBuilder("m")
      .where("m.conversationId = :conversationId", { conversationId })
      .andWhere("m.deletedAt IS NULL")
      .orderBy("m.createdAt", "DESC")
      .take(take);

    if (cursor) {
      const cursorMsg = await this.messageRepo.findOne({
        where: { id: cursor },
      });
      if (cursorMsg)
        qb.andWhere("m.createdAt < :cursorDate", {
          cursorDate: cursorMsg.createdAt,
        });
    }

    const messages = await qb.getMany();
    const nextCursor =
      messages.length === take ? messages[messages.length - 1].id : null;
    return { messages: messages.reverse(), nextCursor };
  }

  async markAsRead(messageId: string): Promise<void> {
    await this.messageRepo.update(messageId, { status: MessageStatus.READ });
  }
}
