import { Roles } from '../auth/roles.decorator.js';
import { RolesGuard } from '../auth/roles.guard.js';
import { Body, Controller, Get, Param, Query, Put, Req, UseGuards } from '@nestjs/common';

import {  ProfileService } from './profile.service.js';
import { AuthGuard } from '../auth/auth.guard.js';

@Controller('profile')
export class ProfileController {
  constructor(private  profileService: ProfileService) {}

  
  @Get('student')
  @UseGuards(AuthGuard, RolesGuard) // Blocks request if not logged in
@Roles('Student')
  async checkStudentProfile(@Req() req: any) {
    // req.user is automatically populated by AuthGuard
    let profile = await this.profileService.checkStudentProfile(req.user);
    return {
      success: true,
      profile: profile,
    };
  }

    @Get('staff')
  @UseGuards(AuthGuard, RolesGuard) // Blocks request if not logged in
@Roles('Staff')
  async checkStaffProfile(@Req() req: any) {
    // req.user is automatically populated by AuthGuard
    let profile = await this.profileService.checkStaffProfile(req.user);
    return {
      success: true,
      profile: profile,
    };
  }

    @Put('student')
  @UseGuards(AuthGuard, RolesGuard) // Blocks request if not logged in
@Roles('Student')
  async updateStudentProfile(@Req() req: any) {
    // req.user is automatically populated by AuthGuard
    let profile = await this.profileService.updateStudentProfile(req.user, req.body);
    return {
      success: true,
      profile: profile,
    };
  }

      @Put('staff')
  @UseGuards(AuthGuard, RolesGuard) // Blocks request if not logged in
@Roles('Staff')
  async updateStaffProfile(@Req() req: any) {
    // req.user is automatically populated by AuthGuard
    let profile = await this.profileService.updateStaffProfile(req.user, req.body);
    return {
      success: true,
      profile: profile,
    };
  }



  @Get('students') @UseGuards(AuthGuard,RolesGuard) @Roles('Staff')
  async students(@Query('q') q='',@Query('offset') offset='0') { return {success:true,...await this.profileService.listStudents(q,offset)}; }
  @Get('students/:id/history') @UseGuards(AuthGuard,RolesGuard) @Roles('Staff')
  async studentHistory(@Param('id') id:string) { return {success:true,history:await this.profileService.studentHistory(id)}; }
  @Get('students/:id') @UseGuards(AuthGuard,RolesGuard) @Roles('Staff')
  async student(@Param('id') id:string) { return {success:true,profile:await this.profileService.getStudentById(id)}; }
  @Put('students/:id') @UseGuards(AuthGuard,RolesGuard) @Roles('Staff')
  async editStudent(@Param('id') id:string,@Body() body:unknown) { return {success:true,message:'Student profile updated.',profile:await this.profileService.editStudent(id,body)}; }
}