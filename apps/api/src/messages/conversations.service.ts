import {
  Injectable, NotFoundException,
  BadRequestException, ForbiddenException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, IsNull } from 'typeorm';
import { Conversation, ConversationType } from './entities/conversation.entity';
import { ConversationMember } from './entities/conversation-member.entity';
import { Message } from './entities/message.entity';

@Injectable()
export class ConversationsService {
  constructor(
    @InjectRepository(Conversation)
    private convRepo: Repository<Conversation>,
    @InjectRepository(ConversationMember)
    private memberRepo: Repository<ConversationMember>,
    @InjectRepository(Message)
    private messageRepo: Repository<Message>,
  ) {}

  async create(creatorId: string, type: ConversationType, memberIds: string[], name?: string) {
    if (memberIds.length === 0) throw new BadRequestException('MEMBER_REQUIRED');
    if (type === ConversationType.GROUP && memberIds.length > 49) {
      throw new BadRequestException('MAX_50_MEMBERS');
    }

    // Direct: kiểm tra conversation đã tồn tại chưa
    if (type === ConversationType.DIRECT) {
      const otherId = memberIds[0];
      const existing = await this.findDirectConversation(creatorId, otherId);
      if (existing) return existing;
    }

    // Tạo conversation mới
    const conv = this.convRepo.create({ type, name, createdById: creatorId });
    await this.convRepo.save(conv);

    // Thêm tất cả members (bao gồm creator)
    const allMemberIds = [...new Set([creatorId, ...memberIds])];
    const members = allMemberIds.map((userId) =>
      this.memberRepo.create({ conversationId: conv.id, userId }),
    );
    await this.memberRepo.save(members);

    return conv;
  }

  async listForUser(userId: string) {
    // Lấy tất cả conversations user tham gia, kèm last message
    const memberRows = await this.memberRepo.find({
      where: { userId },
      relations: ['conversation', 'conversation.members', 'conversation.members.user'],
      order: { conversation: { updatedAt: 'DESC' } } as any,
    });

    return Promise.all(
      memberRows.map(async (row) => {
        const lastMessage = await this.messageRepo.findOne({
          where: { conversationId: row.conversationId, deletedAt: IsNull() },
          order: { createdAt: 'DESC' },
        });

        const unreadCount = await this.messageRepo.count({
          where: {
            conversationId: row.conversationId,
            status: 'sent' as any,
          },
        });

        return {
          id: row.conversation.id,
          type: row.conversation.type,
          name: row.conversation.name,
          members: row.conversation.members.map((m) => ({
            userId: m.userId,
            username: m.user?.username,
            displayName: m.user?.displayName,
          })),
          lastMessage: lastMessage
            ? {
                id: lastMessage.id,
                senderId: lastMessage.senderId,
                bodyPreview: null,  // zero-knowledge: không expose ciphertext ở đây
                messageType: lastMessage.messageType,
                createdAt: lastMessage.createdAt,
              }
            : null,
          unreadCount,
          updatedAt: row.conversation.updatedAt,
        };
      }),
    );
  }

  async assertMember(conversationId: string, userId: string) {
    const member = await this.memberRepo.findOne({
      where: { conversationId, userId },
    });
    if (!member) throw new ForbiddenException('NOT_MEMBER');
    return member;
  }

  private async findDirectConversation(userA: string, userB: string) {
    // Tìm conversation direct có đúng 2 members là userA và userB
    const result = await this.convRepo
      .createQueryBuilder('c')
      .innerJoin('c.members', 'ma', 'ma.user_id = :userA', { userA })
      .innerJoin('c.members', 'mb', 'mb.user_id = :userB', { userB })
      .where('c.type = :type', { type: ConversationType.DIRECT })
      .getOne();
    return result;
  }
}